import { describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import { handleStripeEvent, type WebhookDeps } from "@/lib/billing/webhook";

function deps(): WebhookDeps & { seen: Set<string> } {
  const seen = new Set<string>();
  return {
    seen,
    claim: vi.fn(async (id: string) => (seen.has(id) ? "done" as const : "claimed" as const)),
    markProcessed: vi.fn(async (id: string) => void seen.add(id)),
    syncSubscription: vi.fn(async () => "user_1"),
    markCanceled: vi.fn(async () => {}),
    log: vi.fn(async () => {}),
  };
}

const event = (type: string, object: object, id = `evt_${Math.random()}`) => ({ id, type, data: { object } }) as unknown as Stripe.Event;

describe("Stripe webhook handling", () => {
  it("syncs the subscription when Checkout completes", async () => {
    const d = deps();
    const out = await handleStripeEvent(event("checkout.session.completed", { mode: "subscription", subscription: "sub_123", amount_total: 1900 }), d);
    expect(out).toBe("processed");
    expect(d.syncSubscription).toHaveBeenCalledWith("sub_123");
    expect(d.log).toHaveBeenCalledWith("user_1", "billing.checkout_completed", expect.objectContaining({ subscription: "sub_123" }));
  });

  it("ignores one-off payment Checkout sessions", async () => {
    const d = deps();
    expect(await handleStripeEvent(event("checkout.session.completed", { mode: "payment", subscription: null }), d)).toBe("ignored");
    expect(d.syncSubscription).not.toHaveBeenCalled();
  });

  it("is idempotent: a replayed event is acknowledged but not processed twice", async () => {
    const d = deps();
    const e = event("customer.subscription.updated", { id: "sub_1", status: "active" }, "evt_same");
    expect(await handleStripeEvent(e, d)).toBe("processed");
    expect(await handleStripeEvent(e, d)).toBe("duplicate");
    expect(d.syncSubscription).toHaveBeenCalledTimes(1);
  });

  it("re-fetches the subscription instead of trusting the event payload (out-of-order safe)", async () => {
    const d = deps();
    await handleStripeEvent(event("customer.subscription.updated", { id: "sub_9", status: "incomplete" }), d);
    expect(d.syncSubscription).toHaveBeenCalledWith("sub_9");
  });

  it("marks deleted subscriptions as canceled", async () => {
    const d = deps();
    await handleStripeEvent(event("customer.subscription.deleted", { id: "sub_2", metadata: { userId: "u2" } }), d);
    expect(d.markCanceled).toHaveBeenCalledWith("sub_2");
    expect(d.log).toHaveBeenCalledWith("u2", "billing.subscription_canceled", { subscription: "sub_2" });
  });

  it("handles invoice events using the new parent.subscription_details shape", async () => {
    const d = deps();
    await handleStripeEvent(event("invoice.payment_failed", { id: "in_1", amount_due: 1900, parent: { subscription_details: { subscription: "sub_3" } } }), d);
    expect(d.syncSubscription).toHaveBeenCalledWith("sub_3");
    expect(d.log).toHaveBeenCalledWith("user_1", "billing.payment_failed", expect.anything());
  });

  it("ignores unrelated events", async () => {
    const d = deps();
    expect(await handleStripeEvent(event("customer.created", { id: "cus_1" }), d)).toBe("ignored");
  });
});
