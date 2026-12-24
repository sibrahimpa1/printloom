import { rm } from "node:fs/promises";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { eq } from "drizzle-orm";
import { db, schema, sql } from "@/lib/db";
import { cancelBatch, getBatch, listBatches } from "@/lib/batches";
import { batchFile, recoverBatches, runBatch } from "@/lib/jobs/run-batch";
import { autoSnapshot, copyProject, getVersion, listVersions, nameVersion } from "@/lib/versions";
import { closeBrowser } from "@/lib/export/pdf";
import { chromeUp, databaseUp, doc, dropUser, makeUser } from "./helpers";

let up = false;
let user: Awaited<ReturnType<typeof makeUser>>;
let project: typeof schema.projects.$inferSelect;
const spec = doc([{ id: "h", type: "heading", level: 1, text: "Dear {{name}}" }], { title: "Card for {{name}}" });
const files: string[] = [];

beforeAll(async () => {
  up = (await databaseUp()) && chromeUp();
  if (!up) return;
  user = await makeUser();
  [project] = await db.insert(schema.projects).values({ userId: user.id, kind: "document", categorySlug: "invitation", title: "Card", spec, status: "ready" }).returning();
});
afterAll(async () => {
  if (up) await dropUser(user.id);
  for (const f of files) await rm(f, { recursive: true, force: true });
  await closeBrowser();
  await sql.end({ timeout: 2 });
});

async function batch(names: string[], over: Partial<typeof schema.batches.$inferInsert> = {}) {
  const [b] = await db.insert(schema.batches).values({ userId: user.id, projectId: project.id, spec, output: "zip", total: names.length, ...over }).returning();
  await db.insert(schema.batchItems).values(names.map((name, position) => ({ batchId: b.id, position, values: { name }, fileName: `card-${position}` })));
  files.push(batchFile(b).replace(/\/[^/]+$/, ""));
  return b;
}
const items = (id: string) => db.select().from(schema.batchItems).where(eq(schema.batchItems.batchId, id)).orderBy(schema.batchItems.position);

describe("personalised runs", () => {
  it("prints one file per customer and flags the row that needs a look", async (ctx) => {
    if (!up) ctx.skip();
    const b = await batch(["Ana", "Bo", ""]);
    await Promise.all([runBatch(b.id), runBatch(b.id)]); // delivered twice
    expect(await getBatch(user.id, b.id)).toMatchObject({ status: "done", attempts: 1 });
    expect((await items(b.id)).map((i) => [i.status, i.note])).toEqual([["ok", null], ["ok", null], ["problem", "No name"]]);
    const zip = await JSZip.loadAsync(await readFile(batchFile(b)));
    expect(Object.keys(zip.files)).toEqual(["card-0.pdf", "card-1.pdf", "card-2.pdf"]);
    expect((await PDFDocument.load(await zip.file("card-1.pdf")!.async("uint8array"))).getTitle()).toBe("Card for Bo");
    expect((await listBatches(user.id, project.id))[0]).toMatchObject({ done: 3, problems: 1 });
    expect(await getBatch((await makeUser().then(async (o) => { await dropUser(o.id); return o; })).id, b.id)).toBeNull();
  });

  it("joins every copy into one PDF, in list order", async (ctx) => {
    if (!up) ctx.skip();
    const b = await batch(Array.from({ length: 12 }, (_, i) => `Guest ${i}`), { output: "pdf" });
    await runBatch(b.id);
    const all = await PDFDocument.load(await readFile(batchFile(b)));
    expect([all.getPageCount(), all.getTitle()]).toEqual([12, "Card for"]);
  });

  it("puts every copy on shared sheets, two sides at a time", async (ctx) => {
    if (!up) ctx.skip();
    const print = { target: "shop" as const, bleed: true, marks: true, layout: { kind: "four" as const, paper: "same" as const, sides: 1 as const, copies: 1 } };
    const names = Array.from({ length: 9 }, (_, i) => `Guest ${i}`);
    const cards = await batch(names, { output: "sheets", spec: { ...spec, print } });
    await runBatch(cards.id);
    const pdf = await PDFDocument.load(await readFile(batchFile(cards)));
    expect([pdf.getPageCount(), pdf.getTitle()]).toEqual([3, "Card for"]);
    const books = await batch(names.slice(0, 2), { output: "sheets", spec: { ...spec, print: { ...print, layout: { ...print.layout, kind: "booklet" } } } });
    await runBatch(books.id);
    expect((await PDFDocument.load(await readFile(batchFile(books)))).getPageCount()).toBe(4);
  });

  it("carries on after a crash without printing finished copies again, and gives up in the end", async (ctx) => {
    if (!up) ctx.skip();
    const past = new Date(Date.now() - 1000);
    const b = await batch(["Ana", "Bo"], { status: "running", attempts: 1, leaseUntil: past });
    const enqueue = vi.fn(async () => null);
    await recoverBatches(enqueue);
    expect(enqueue).toHaveBeenCalledWith(b.id);
    await recoverBatches(enqueue); // the next sweep leaves it alone
    expect(enqueue).toHaveBeenCalledTimes(1);
    await runBatch(b.id);
    expect(await getBatch(user.id, b.id)).toMatchObject({ status: "done", attempts: 2 });

    const dead = await batch(["Ana"], { status: "running", attempts: 3, leaseUntil: past });
    await recoverBatches(enqueue);
    expect((await getBatch(user.id, dead.id))!.status).toBe("failed");
  });

  it("stops when it is cancelled", async (ctx) => {
    if (!up) ctx.skip();
    const b = await batch(Array.from({ length: 40 }, (_, i) => `Guest ${i}`));
    const running = runBatch(b.id);
    await vi.waitFor(async () => expect((await items(b.id)).some((i) => i.status !== "waiting")).toBe(true), { timeout: 15_000 });
    await cancelBatch(b.id);
    await running;
    expect((await getBatch(user.id, b.id))!.status).toBe("canceled");
    expect((await items(b.id)).filter((i) => i.status === "waiting").length).toBeGreaterThan(0);
  });
});

describe("version history", () => {
  it("snapshots an edited product at most every ten minutes, and keeps named versions", async (ctx) => {
    if (!up) ctx.skip();
    const snap = (version: number) => db.transaction((tx) => autoSnapshot(tx, { ...project, version }));
    await snap(1);
    await snap(2);
    expect((await listVersions(project.id)).map((v) => v.number)).toEqual([1]);
    const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);
    await db.update(schema.projectVersions).set({ createdAt: minutesAgo(11) }).where(eq(schema.projectVersions.projectId, project.id));
    await snap(3);
    expect((await listVersions(project.id)).map((v) => v.number)).toEqual([3, 1]);

    await nameVersion(project, "Sent to client");
    await db.insert(schema.projectVersions).values(Array.from({ length: 60 }, (_, i) => ({ projectId: project.id, number: 100 + i, spec, createdAt: minutesAgo(500 - i) })));
    await db.update(schema.projectVersions).set({ createdAt: minutesAgo(1000) }).where(eq(schema.projectVersions.name, "Sent to client"));
    await db.update(schema.projectVersions).set({ createdAt: minutesAgo(12) }).where(eq(schema.projectVersions.number, 3));
    await snap(4);
    const all = await listVersions(project.id);
    expect(all.filter((v) => !v.name)).toHaveLength(40);
    expect(all.some((v) => v.name === "Sent to client")).toBe(true);
  });

  it("opens an old version as a separate product", async (ctx) => {
    if (!up) ctx.skip();
    const [v] = await listVersions(project.id);
    const id = await copyProject(project, (await getVersion(project.id, v.id))!.spec);
    const [copy] = await db.select().from(schema.projects).where(eq(schema.projects.id, id));
    expect(copy).toMatchObject({ title: "Card (copy)", version: 1, userId: user.id });
    expect(await getVersion(id, v.id)).toBeNull(); // versions stay with their own product
  });
});
