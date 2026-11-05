import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, schema } from "../db";
import { PLANS, type Interval } from "./plans";

/**
 * Demo billing — used only when STRIPE_SECRET_KEY is empty, so the paywall,
 * entitlements and credits can be exercised before Stripe keys exist.
 * Writes the same `subscriptions` rows the Stripe webhook writes.
 */
export async function startDemoSubscription(userId: string, plan: "creator" | "pro", interval: Interval) {
  const now = new Date();
  const end = new Date(now);
  if (interval === "month") end.setUTCMonth(end.getUTCMonth() + 1);
  else end.setUTCFullYear(end.getUTCFullYear() + 1);
  await db.update(schema.subscriptions).set({ status: "canceled", updatedAt: now }).where(and(eq(schema.subscriptions.userId, userId), eq(schema.subscriptions.demo, true)));
  await db.insert(schema.subscriptions).values({
    id: `demo_${randomUUID()}`, userId, status: "active", plan, interval, amountCents: PLANS[plan].priceCents[interval],
    currentPeriodStart: now, currentPeriodEnd: end, cancelAtPeriodEnd: false, demo: true,
  });
}

export async function setDemoCancel(userId: string, cancel: boolean) {
  await db.update(schema.subscriptions).set({ cancelAtPeriodEnd: cancel, updatedAt: new Date() }).where(and(eq(schema.subscriptions.userId, userId), eq(schema.subscriptions.demo, true), eq(schema.subscriptions.status, "active")));
}

export async function endDemoNow(userId: string) {
  await db.update(schema.subscriptions).set({ status: "canceled", updatedAt: new Date() }).where(and(eq(schema.subscriptions.userId, userId), eq(schema.subscriptions.demo, true)));
}
