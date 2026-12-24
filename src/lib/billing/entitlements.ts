import { and, desc, eq, gte, ne, sql } from "drizzle-orm";
import { db, schema } from "../db";
import type { User } from "../db/schema";
import { features } from "../env";
import { entitlementFor, creditsRemaining, type Entitlement } from "./plans";

export interface Account {
  entitlement: Entitlement;
  creditsUsed: number;
  creditsLeft: number;
  creditsTotal: number;
}

/** Simulated subscriptions stop counting the moment demo billing is off (Stripe connected, or a public deployment). */
export const countable = <T extends { demo: boolean }>(subs: T[], demoAllowed = features.demoBilling): T[] => subs.filter((s) => !s.demo || demoAllowed);

export async function getAccount(user: Pick<User, "id" | "bonusCredits">): Promise<Account> {
  const subs = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.userId, user.id)).orderBy(desc(schema.subscriptions.updatedAt));
  const entitlement = entitlementFor(countable(subs));
  const creditsUsed = await creditsUsedSince(user.id, entitlement.periodStart);
  return {
    entitlement,
    creditsUsed,
    creditsLeft: creditsRemaining(entitlement, creditsUsed, user.bonusCredits),
    creditsTotal: entitlement.plan.monthlyCredits + user.bonusCredits,
  };
}

export async function creditsUsedSince(userId: string, since: Date, tx: Pick<typeof db, "select"> = db): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`coalesce(sum(${schema.aiUsage.credits}), 0)::int` })
    .from(schema.aiUsage)
    .where(and(eq(schema.aiUsage.userId, userId), gte(schema.aiUsage.createdAt, since), ne(schema.aiUsage.status, "failed")));
  return row?.n ?? 0;
}

export class OutOfCreditsError extends Error {
  constructor(public needed: number, public left: number) {
    super(`This needs ${needed} credit${needed === 1 ? "" : "s"} and you have ${left} left this month.`);
  }
}

/**
 * Atomically reserve credits for a generation. A per-user advisory lock makes
 * concurrent requests (double clicks, two tabs) queue up instead of both
 * passing the balance check.
 */
export async function reserveCredits(user: Pick<User, "id" | "bonusCredits">, credits: number, meta: { projectId: string; kind: string; categorySlug: string }) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${user.id}))`);
    const subs = await tx.select().from(schema.subscriptions).where(eq(schema.subscriptions.userId, user.id));
    const ent = entitlementFor(countable(subs));
    const used = await creditsUsedSince(user.id, ent.periodStart, tx);
    const left = creditsRemaining(ent, used, user.bonusCredits);
    if (left < credits) throw new OutOfCreditsError(credits, left);
    const [row] = await tx.insert(schema.aiUsage).values({ userId: user.id, credits, status: "pending", projectId: meta.projectId, kind: meta.kind, categorySlug: meta.categorySlug }).returning();
    return row;
  });
}
