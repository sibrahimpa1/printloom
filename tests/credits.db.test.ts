/**
 * Integration test against a real Postgres (docker compose / CI service).
 * Skipped automatically when no database is reachable.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema, sql } from "@/lib/db";
import { reserveCredits, OutOfCreditsError, getAccount } from "@/lib/billing/entitlements";

let up = false;
const email = `credits-${randomUUID()}@test.local`;
let userId = "";

beforeAll(async () => {
  try {
    await sql`select 1 from users limit 1`;
    up = true;
  } catch {
    up = false;
    return;
  }
  const [u] = await db.insert(schema.users).values({ email, passwordHash: "x" }).returning();
  userId = u.id;
});

afterAll(async () => {
  if (up) await db.delete(schema.users).where(eq(schema.users.email, email));
  await sql.end({ timeout: 2 });
});

describe("credit reservation", () => {
  it("never lets concurrent generations overspend the monthly allowance", async (ctx) => {
    if (!up) ctx.skip();
    const user = { id: userId, bonusCredits: 0 };
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => reserveCredits(user, 1, { projectId: randomUUID(), kind: "document", categorySlug: "ebook" })));
    const ok = results.filter((r) => r.status === "fulfilled").length;
    const rejected = results.filter((r) => r.status === "rejected");
    expect(ok).toBe(3); // free plan = 3 credits
    expect(rejected.every((r) => (r as PromiseRejectedResult).reason instanceof OutOfCreditsError)).toBe(true);
    expect((await getAccount(user)).creditsLeft).toBe(0);
  });

  it("refunds failed generations", async (ctx) => {
    if (!up) ctx.skip();
    await db.update(schema.aiUsage).set({ status: "failed" }).where(eq(schema.aiUsage.userId, userId));
    expect((await getAccount({ id: userId, bonusCredits: 0 })).creditsLeft).toBe(3);
  });

  it("paid subscriptions raise the allowance immediately", async (ctx) => {
    if (!up) ctx.skip();
    const now = new Date();
    await db.insert(schema.subscriptions).values({ id: `sub_test_${randomUUID()}`, userId, status: "active", plan: "pro", interval: "month", currentPeriodStart: now, currentPeriodEnd: new Date(now.getTime() + 30 * 86400_000) });
    const acc = await getAccount({ id: userId, bonusCredits: 0 });
    expect(acc.entitlement.plan.id).toBe("pro");
    expect(acc.creditsLeft).toBe(250);
  });
});
