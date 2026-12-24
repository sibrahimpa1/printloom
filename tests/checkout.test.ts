import { afterEach, describe, expect, it, vi } from "vitest";
import type { User } from "@/lib/db/schema";

afterEach(() => { vi.resetModules(); vi.unstubAllEnvs(); vi.doUnmock("stripe"); });

async function choosePro(existing: string[]) {
  vi.stubEnv("STRIPE_SECRET_KEY", "test-key-not-real");
  const checkout = vi.fn(async () => ({ url: "checkout" })), portal = vi.fn(async () => ({ url: "portal" }));
  vi.doMock("stripe", () => ({
    default: class {
      prices = { list: async () => ({ data: ["creator_monthly", "creator_annual", "pro_monthly", "pro_annual"].map((k) => ({ id: k, lookup_key: `printloom_${k}` })) }) };
      subscriptions = { list: async () => ({ data: existing.map((status) => ({ status })) }) };
      checkout = { sessions: { create: checkout } };
      billingPortal = { configurations: { list: async () => ({ data: [{ id: "c", metadata: { printloom: "1" } }] }) }, sessions: { create: portal } };
    },
  }));
  const { createCheckoutSession } = await import("@/lib/billing/stripe");
  return createCheckoutSession({ id: "u", stripeCustomerId: "cus_1" } as User, "pro", "month");
}

describe("choosing a plan", () => {
  it("changes a running subscription instead of selling a second one", async () => {
    expect([await choosePro(["active"]), await choosePro(["past_due"]), await choosePro(["canceled", "trialing"])]).toEqual(["portal", "portal", "portal"]);
  });
  it("opens checkout for somebody without one", async () => {
    expect([await choosePro([]), await choosePro(["canceled", "incomplete_expired"])]).toEqual(["checkout", "checkout"]);
  });
});
