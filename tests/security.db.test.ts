import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db, schema, sql } from "@/lib/db";
import { allow } from "@/lib/rate-limit";
import { inlineImages, readAssetFor, saveAsset, shareAssets, deleteAsset, BadImageError } from "@/lib/storage";
import { claimStripeEvent, markStripeEventProcessed, releaseStripeEvent } from "@/lib/billing/events";
import { recoverGenerations, runGeneration } from "@/lib/jobs/run-generation";
import { getOwnedProject } from "@/lib/projects";
import { databaseUp, doc, dropUser, makeUser } from "./helpers";

let up = false;
let alice: Awaited<ReturnType<typeof makeUser>>, bob: typeof alice;
const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>`);

beforeAll(async () => {
  up = await databaseUp();
  if (up) [alice, bob] = [await makeUser(), await makeUser()];
});
afterAll(async () => {
  if (up) { await dropUser(alice.id); await dropUser(bob.id); }
  await sql.end({ timeout: 2 });
});

describe("assets", () => {
  it("never puts someone else's upload into your export", async (ctx) => {
    if (!up) ctx.skip();
    const a = await saveAsset(alice.id, svg, "logo.svg");
    const spec = doc([{ id: "i", type: "image", assetId: a.id, height: 100 }]);
    expect((await inlineImages(spec, alice.id)).size).toBe(1);
    expect((await inlineImages(spec, bob.id)).size).toBe(0);
    expect(await readAssetFor(bob.id, a.id)).toBeNull();
    await shareAssets(spec); // publishing a template makes its images readable
    expect(await readAssetFor(bob.id, a.id)).not.toBeNull();
    await deleteAsset(a.id);
  });

  it("refuses files that aren't images, whatever they are called", async (ctx) => {
    if (!up) ctx.skip();
    await expect(saveAsset(alice.id, Buffer.from("<html>".padEnd(80)), "photo.png")).rejects.toBeInstanceOf(BadImageError);
  });
});

describe("limits", () => {
  it("counts parallel attempts one by one", async (ctx) => {
    if (!up) ctx.skip();
    const key = `test:${randomUUID()}`;
    const results = await Promise.all(Array.from({ length: 30 }, () => allow(key, 8, 60)));
    expect(results.filter(Boolean)).toHaveLength(8);
    await db.update(schema.rateLimits).set({ windowStart: new Date(Date.now() - 61_000) }).where(eq(schema.rateLimits.key, key));
    expect(await allow(key, 8, 60)).toBe(true);
    await db.delete(schema.rateLimits).where(eq(schema.rateLimits.key, key));
  });
});

describe("Stripe events", () => {
  it("lets one handler work on an event, and takes over from one that died", async (ctx) => {
    if (!up) ctx.skip();
    const id = `evt_${randomUUID()}`;
    const first = await Promise.all([claimStripeEvent(id, "t"), claimStripeEvent(id, "t")]);
    expect(first.sort()).toEqual(["busy", "claimed"]);
    await db.update(schema.stripeEvents).set({ claimedAt: new Date(Date.now() - 6 * 60_000) }).where(eq(schema.stripeEvents.id, id));
    expect(await claimStripeEvent(id, "t")).toBe("claimed"); // the first handler never finished
    await releaseStripeEvent(id);
    expect(await claimStripeEvent(id, "t")).toBe("claimed");
    await markStripeEventProcessed(id);
    expect(await claimStripeEvent(id, "t")).toBe("done");
    await db.delete(schema.stripeEvents).where(eq(schema.stripeEvents.id, id));
  });
});

describe("generation recovery", () => {
  const params = { kind: "document", category: "ebook", topic: "Morning routines", pages: 5, styleId: "minimal", pageSize: "letter" };
  async function project(over: Partial<typeof schema.projects.$inferInsert>) {
    const [p] = await db.insert(schema.projects).values({ userId: alice.id, kind: "document", categorySlug: "ebook", title: "x", params, ...over }).returning();
    const [u] = await db.insert(schema.aiUsage).values({ userId: alice.id, projectId: p.id, kind: "document", categorySlug: "ebook", credits: 1, status: "pending" }).returning();
    return { p, u };
  }
  const usage = async (id: string) => (await db.select().from(schema.aiUsage).where(eq(schema.aiUsage.id, id)))[0];
  const read = async (id: string) => (await db.select().from(schema.projects).where(eq(schema.projects.id, id)))[0];

  it("runs a job once even when it is delivered twice at the same time", async (ctx) => {
    if (!up) ctx.skip();
    const { p, u } = await project({ status: "queued" });
    await Promise.all([runGeneration(p.id, u.id), runGeneration(p.id, u.id)]);
    const done = await read(p.id);
    expect(done.error).toBeNull();
    expect(done.status).toBe("ready");
    expect(done.attempts).toBe(1);
    expect((await usage(u.id)).status).toBe("succeeded");
  });

  it("requeues work from a crashed worker, then gives up and refunds", async (ctx) => {
    if (!up) ctx.skip();
    const past = new Date(Date.now() - 60_000);
    const { p, u } = await project({ status: "generating", attempts: 1, leaseUntil: past });
    const enqueue = vi.fn(async () => null);
    await recoverGenerations(enqueue);
    expect(enqueue).toHaveBeenCalledWith({ projectId: p.id, usageId: u.id });
    expect((await read(p.id)).status).toBe("queued");

    await db.update(schema.projects).set({ status: "generating", attempts: 2, leaseUntil: past }).where(eq(schema.projects.id, p.id));
    await recoverGenerations(enqueue);
    expect((await read(p.id)).status).toBe("failed");
    expect((await usage(u.id)).status).toBe("failed"); // failed usage costs no credits
  });

  it("hides internal errors from the customer", async (ctx) => {
    if (!up) ctx.skip();
    const { p, u } = await project({ status: "queued", params: { kind: "document" } });
    await runGeneration(p.id, u.id);
    expect((await read(p.id)).error).toBe("Something went wrong while generating.");
    expect((await usage(u.id)).status).toBe("failed");
  });

  it("treats a deleted product as gone until it is restored", async (ctx) => {
    if (!up) ctx.skip();
    const { p } = await project({ status: "ready", deletedAt: new Date() });
    expect(await getOwnedProject(alice, p.id)).toBeNull();
  });
});
