/**
 * Plans and entitlements — pure functions, no I/O, fully unit-tested.
 * Stripe (or demo billing) only tells us *which* subscription a user has;
 * everything a user may do is derived here.
 */

export type PlanId = "free" | "creator" | "pro";
export type Interval = "month" | "year";

export interface Plan {
  id: PlanId;
  name: string;
  monthlyCredits: number;
  maxPages: number;
  /** Most copies in one personalised run. */
  maxCopies: number;
  exports: boolean;
  googleSheets: boolean;
  premiumTemplates: boolean;
  commercialLicense: boolean;
  priceCents: { month: number; year: number };
}

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free", name: "Free",
    monthlyCredits: 3, maxPages: 6, maxCopies: 0, exports: false, googleSheets: false, premiumTemplates: false, commercialLicense: false,
    priceCents: { month: 0, year: 0 },
  },
  creator: {
    id: "creator", name: "Creator",
    monthlyCredits: 60, maxPages: 20, maxCopies: 100, exports: true, googleSheets: true, premiumTemplates: true, commercialLicense: true,
    priceCents: { month: 1900, year: 19000 },
  },
  pro: {
    id: "pro", name: "Pro",
    monthlyCredits: 250, maxPages: 40, maxCopies: 500, exports: true, googleSheets: true, premiumTemplates: true, commercialLicense: true,
    priceCents: { month: 3900, year: 39000 },
  },
};

export const PAID_PLANS: PlanId[] = ["creator", "pro"];

export function lookupKey(plan: Exclude<PlanId, "free">, interval: Interval): string {
  return `printloom_${plan}_${interval === "month" ? "monthly" : "annual"}`;
}

export function parseLookupKey(key: string | null | undefined): { plan: Exclude<PlanId, "free">; interval: Interval } | null {
  const m = /^printloom_(creator|pro)_(monthly|annual)$/.exec(key ?? "");
  if (!m) return null;
  return { plan: m[1] as "creator" | "pro", interval: m[2] === "monthly" ? "month" : "year" };
}

/** Stripe statuses that grant paid access. past_due keeps access while Stripe retries the card. */
export const ACTIVE_STATUSES = ["active", "trialing", "past_due"];

export interface SubscriptionLike {
  status: string;
  plan: "creator" | "pro";
  interval: Interval;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  cancelAtPeriodEnd: boolean;
}

export interface Entitlement {
  plan: Plan;
  active: boolean;
  status: string;
  interval: Interval | null;
  periodStart: Date;
  periodEnd: Date;
  cancelAtPeriodEnd: boolean;
  pastDue: boolean;
}

function monthWindow(now: Date): { start: Date; end: Date } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { start, end };
}

/** The same day `n` months on, or the last day of a shorter month: 31 January, 28 February, 31 March. */
export function addMonths(from: Date, n: number): Date {
  const d = new Date(from);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(from.getUTCDate(), last));
  return d;
}

/** Pick the subscription that should apply (best active one) and derive the entitlement. */
export function entitlementFor(subs: SubscriptionLike[], now = new Date()): Entitlement {
  const rank = (s: SubscriptionLike) => (s.plan === "pro" ? 2 : 1);
  const active = subs
    .filter((s) => ACTIVE_STATUSES.includes(s.status) && s.currentPeriodEnd.getTime() > now.getTime() - 3 * 86400_000)
    .sort((a, b) => rank(b) - rank(a))[0];
  if (!active) {
    const { start, end } = monthWindow(now);
    return { plan: PLANS.free, active: false, status: subs[0]?.status ?? "none", interval: null, periodStart: start, periodEnd: end, cancelAtPeriodEnd: false, pastDue: false };
  }
  // Credits reset monthly even on annual plans: use the monthly slice of the billing period.
  let periodStart = active.currentPeriodStart;
  let periodEnd = active.currentPeriodEnd;
  if (active.interval === "year") {
    let n = 1;
    while (addMonths(active.currentPeriodStart, n).getTime() <= now.getTime()) n++;
    periodStart = addMonths(active.currentPeriodStart, n - 1);
    periodEnd = addMonths(active.currentPeriodStart, n);
  }
  return {
    plan: PLANS[active.plan],
    active: true,
    status: active.status,
    interval: active.interval,
    periodStart,
    periodEnd,
    cancelAtPeriodEnd: active.cancelAtPeriodEnd,
    pastDue: active.status === "past_due",
  };
}

export function creditsRemaining(e: Entitlement, usedThisPeriod: number, bonusCredits: number): number {
  return Math.max(0, e.plan.monthlyCredits + bonusCredits - usedThisPeriod);
}

export type Feature = "export" | "googleSheets" | "premiumTemplate";

export function can(e: Entitlement, feature: Feature): boolean {
  switch (feature) {
    case "export": return e.active && e.plan.exports;
    case "googleSheets": return e.active && e.plan.googleSheets;
    case "premiumTemplate": return e.active && e.plan.premiumTemplates;
  }
}

export function formatPrice(cents: number): string {
  return `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
}
