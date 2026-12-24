import type Stripe from "stripe";

/**
 * Stripe webhook logic, separated from I/O so it can be unit-tested with fakes.
 *
 * Design choices:
 *  - Idempotent: every event id is claimed once; replays are acknowledged and skipped.
 *  - Crash-safe: the claim only counts for good once the work is done, so an event whose
 *    handler died is taken up again when Stripe retries it.
 *  - Order-independent: for subscription events we re-fetch the subscription from
 *    Stripe instead of trusting the (possibly stale) payload, so out-of-order
 *    deliveries can't roll a subscription back to an older state.
 */
export interface WebhookDeps {
  /** Claim the event: "claimed", "done" (already processed) or "busy" (someone is on it right now). */
  claim(eventId: string, type: string): Promise<"claimed" | "done" | "busy">;
  markProcessed(eventId: string): Promise<void>;
  /** Re-fetch + store the subscription; returns the user id it belongs to. */
  syncSubscription(subscriptionId: string): Promise<string | null>;
  /** Store a subscription that Stripe already deleted (it can't be re-fetched as active). */
  markCanceled(subscriptionId: string): Promise<void>;
  log(userId: string | null, action: string, detail: Record<string, unknown>): Promise<void>;
}

export type WebhookOutcome = "processed" | "duplicate" | "busy" | "ignored";

const SUB_EVENTS = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "customer.subscription.trial_will_end",
]);

const idOf = (x: string | { id: string } | null | undefined) => (typeof x === "string" ? x : x?.id ?? null);

export async function handleStripeEvent(event: Stripe.Event, deps: WebhookDeps): Promise<WebhookOutcome> {
  const claim = await deps.claim(event.id, event.type);
  if (claim !== "claimed") return claim === "done" ? "duplicate" : "busy";
  const outcome = await apply(event, deps);
  await deps.markProcessed(event.id);
  return outcome;
}

async function apply(event: Stripe.Event, deps: WebhookDeps): Promise<"processed" | "ignored"> {
  if (event.type === "checkout.session.completed") {
    const s = event.data.object as Stripe.Checkout.Session;
    const subId = idOf(s.subscription as string | { id: string } | null);
    if (s.mode !== "subscription" || !subId) return "ignored";
    const userId = await deps.syncSubscription(subId);
    await deps.log(userId, "billing.checkout_completed", { subscription: subId, amount: s.amount_total });
    return "processed";
  }

  if (SUB_EVENTS.has(event.type)) {
    const sub = event.data.object as Stripe.Subscription;
    const userId = await deps.syncSubscription(sub.id);
    await deps.log(userId, `billing.${event.type.replace("customer.subscription.", "subscription_")}`, { subscription: sub.id, status: sub.status });
    return "processed";
  }

  if (event.type === "customer.subscription.deleted") {
    const sub = event.data.object as Stripe.Subscription;
    await deps.markCanceled(sub.id);
    await deps.log(sub.metadata?.userId ?? null, "billing.subscription_canceled", { subscription: sub.id });
    return "processed";
  }

  if (event.type === "invoice.paid" || event.type === "invoice.payment_failed") {
    const inv = event.data.object as Stripe.Invoice;
    const parent = (inv as unknown as { parent?: { subscription_details?: { subscription?: string | { id: string } } } }).parent;
    const subId = idOf(parent?.subscription_details?.subscription ?? (inv as unknown as { subscription?: string }).subscription);
    const userId = subId ? await deps.syncSubscription(subId) : null;
    await deps.log(userId, event.type === "invoice.paid" ? "billing.invoice_paid" : "billing.payment_failed", { invoice: inv.id, amount: inv.amount_paid ?? inv.amount_due });
    return "processed";
  }

  return "ignored";
}
