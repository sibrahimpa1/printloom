import { describe, expect, it } from "vitest";
import { entitlementFor, creditsRemaining, can, lookupKey, parseLookupKey, PLANS, type SubscriptionLike } from "@/lib/billing/plans";
import { creditsFor } from "@/lib/ai/pricing";

const now = new Date("2026-11-15T12:00:00Z");
const sub = (over: Partial<SubscriptionLike> = {}): SubscriptionLike => ({
  status: "active", plan: "creator", interval: "month",
  currentPeriodStart: new Date("2026-11-01T00:00:00Z"), currentPeriodEnd: new Date("2026-12-01T00:00:00Z"),
  cancelAtPeriodEnd: false, ...over,
});

describe("entitlements", () => {
  it("defaults to the free plan with a calendar-month credit window", () => {
    const e = entitlementFor([], now);
    expect(e.plan.id).toBe("free");
    expect(e.active).toBe(false);
    expect(e.periodStart.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(can(e, "export")).toBe(false);
    expect(can(e, "googleSheets")).toBe(false);
  });

  it("grants paid features for active, trialing and past_due subscriptions", () => {
    for (const status of ["active", "trialing", "past_due"]) {
      const e = entitlementFor([sub({ status })], now);
      expect(e.plan.id).toBe("creator");
      expect(can(e, "export")).toBe(true);
      expect(e.pastDue).toBe(status === "past_due");
    }
  });

  it("revokes access for canceled, unpaid and incomplete subscriptions", () => {
    for (const status of ["canceled", "unpaid", "incomplete", "incomplete_expired"]) {
      expect(entitlementFor([sub({ status })], now).plan.id).toBe("free");
    }
  });

  it("revokes access when the period ended more than the grace window ago", () => {
    const e = entitlementFor([sub({ currentPeriodEnd: new Date("2026-11-10T00:00:00Z") })], now);
    expect(e.active).toBe(false);
  });

  it("keeps access until the period ends when cancel_at_period_end is set", () => {
    const e = entitlementFor([sub({ cancelAtPeriodEnd: true })], now);
    expect(e.active).toBe(true);
    expect(e.cancelAtPeriodEnd).toBe(true);
  });

  it("picks the best plan when several subscriptions are active", () => {
    const e = entitlementFor([sub(), sub({ plan: "pro" })], now);
    expect(e.plan.id).toBe("pro");
  });

  it("resets credits monthly on annual plans", () => {
    const e = entitlementFor([sub({ interval: "year", currentPeriodStart: new Date("2026-03-20T00:00:00Z"), currentPeriodEnd: new Date("2027-03-20T00:00:00Z") })], now);
    expect(e.periodStart.toISOString()).toBe("2026-10-20T00:00:00.000Z");
    expect(e.periodEnd.toISOString()).toBe("2026-11-20T00:00:00.000Z");
  });

  it("computes remaining credits including bonus credits and never goes negative", () => {
    const e = entitlementFor([sub()], now);
    expect(creditsRemaining(e, 10, 5)).toBe(PLANS.creator.monthlyCredits - 10 + 5);
    expect(creditsRemaining(e, 999, 0)).toBe(0);
  });
});

describe("pricing helpers", () => {
  it("round-trips Stripe lookup keys", () => {
    expect(lookupKey("pro", "year")).toBe("printloom_pro_annual");
    expect(parseLookupKey("printloom_creator_monthly")).toEqual({ plan: "creator", interval: "month" });
    expect(parseLookupKey("something_else")).toBeNull();
  });

  it("charges more credits for longer documents", () => {
    expect(creditsFor("spreadsheet", 1)).toBe(1);
    expect(creditsFor("document", 6)).toBe(1);
    expect(creditsFor("document", 12)).toBe(2);
    expect(creditsFor("document", 30)).toBe(3);
  });

  it("annual plans cost ten months", () => {
    for (const p of [PLANS.creator, PLANS.pro]) expect(p.priceCents.year).toBe(p.priceCents.month * 10);
  });
});
