import { and, eq, isNull, sql } from "drizzle-orm";
import { db, schema } from "../db";

const t = schema.stripeEvents;

/** Claim an event for five minutes. An unfinished claim older than that belongs to a handler that died. */
export async function claimStripeEvent(id: string, type: string): Promise<"claimed" | "done" | "busy"> {
  const got = await db
    .insert(t)
    .values({ id, type })
    .onConflictDoUpdate({ target: t.id, set: { claimedAt: sql`now()` }, setWhere: sql`${t.processedAt} is null and ${t.claimedAt} < now() - interval '5 minutes'` })
    .returning({ id: t.id });
  if (got.length) return "claimed";
  const [row] = await db.select({ processedAt: t.processedAt }).from(t).where(eq(t.id, id));
  return row?.processedAt ? "done" : "busy";
}

export async function markStripeEventProcessed(id: string) {
  await db.update(t).set({ processedAt: new Date() }).where(eq(t.id, id));
}

/** The handler failed: forget the claim so Stripe's retry is processed. */
export async function releaseStripeEvent(id: string) {
  await db.delete(t).where(and(eq(t.id, id), isNull(t.processedAt)));
}
