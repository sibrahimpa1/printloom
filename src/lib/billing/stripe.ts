import Stripe from "stripe";
import { eq } from "drizzle-orm";
import { db, schema } from "../db";
import { env } from "../env";
import type { User } from "../db/schema";
import { ACTIVE_STATUSES, PLANS, lookupKey, parseLookupKey, type Interval } from "./plans";

let client: Stripe | null = null;
export function stripe(): Stripe {
  if (!env.stripeKey) throw new Error("STRIPE_SECRET_KEY is not set");
  client ??= new Stripe(env.stripeKey, { appInfo: { name: "Printloom" } });
  return client;
}

const LOOKUP_KEYS = (["creator", "pro"] as const).flatMap((p) => (["month", "year"] as const).map((i) => ({ plan: p, interval: i, key: lookupKey(p, i) })));
let priceCache: Record<string, string> | null = null;

/**
 * Make sure the Printloom products and the four prices exist in the connected
 * Stripe account (found by lookup_key, so this is idempotent). Runs from
 * `npm run stripe:setup` and lazily on the first checkout.
 */
export async function ensurePrices(): Promise<Record<string, string>> {
  if (priceCache) return priceCache;
  const s = stripe();
  const found = await s.prices.list({ lookup_keys: LOOKUP_KEYS.map((k) => k.key), active: true, limit: 10 });
  const map: Record<string, string> = Object.fromEntries(found.data.map((p) => [p.lookup_key!, p.id]));
  for (const plan of ["creator", "pro"] as const) {
    const missing = LOOKUP_KEYS.filter((k) => k.plan === plan && !map[k.key]);
    if (!missing.length) continue;
    const products = await s.products.search({ query: `metadata['printloom_plan']:'${plan}'` }).catch(() => ({ data: [] as Stripe.Product[] }));
    const product = products.data[0] ?? (await s.products.create({ name: `Printloom ${PLANS[plan].name}`, description: `Printloom ${PLANS[plan].name} plan`, metadata: { printloom_plan: plan } }));
    for (const k of missing) {
      const price = await s.prices.create({
        product: product.id,
        currency: "usd",
        unit_amount: PLANS[plan].priceCents[k.interval],
        recurring: { interval: k.interval },
        lookup_key: k.key,
        transfer_lookup_key: true,
        nickname: `${PLANS[plan].name} ${k.interval === "month" ? "monthly" : "annual"}`,
      });
      map[k.key] = price.id;
    }
  }
  priceCache = map;
  return map;
}

let portalConfigId: string | null = null;
/** Test-mode accounts have no default portal configuration until one is saved — create ours. */
export async function ensurePortalConfiguration(): Promise<string> {
  if (portalConfigId) return portalConfigId;
  const s = stripe();
  const existing = await s.billingPortal.configurations.list({ active: true, limit: 20 });
  const ours = existing.data.find((c) => c.metadata?.printloom === "1");
  if (ours) return (portalConfigId = ours.id);
  const prices = await ensurePrices();
  const products = new Map<string, string[]>();
  for (const id of Object.values(prices)) {
    const p = await s.prices.retrieve(id);
    const prod = typeof p.product === "string" ? p.product : p.product.id;
    products.set(prod, [...(products.get(prod) ?? []), id]);
  }
  const cfg = await s.billingPortal.configurations.create({
    business_profile: { headline: "Manage your Printloom subscription" },
    metadata: { printloom: "1" },
    features: {
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      customer_update: { enabled: true, allowed_updates: ["email", "address"] },
      subscription_cancel: { enabled: true, mode: "at_period_end" },
      subscription_update: {
        enabled: true,
        default_allowed_updates: ["price"],
        proration_behavior: "create_prorations",
        products: [...products.entries()].map(([product, prices]) => ({ product, prices })),
      },
    },
  });
  return (portalConfigId = cfg.id);
}

export async function ensureCustomer(user: User): Promise<string> {
  if (user.stripeCustomerId) return user.stripeCustomerId;
  const c = await stripe().customers.create({ email: user.email, name: user.name || undefined, metadata: { userId: user.id } });
  await db.update(schema.users).set({ stripeCustomerId: c.id }).where(eq(schema.users.id, user.id));
  return c.id;
}

/** Where choosing a plan leads: checkout the first time, afterwards the portal, which changes the subscription instead of adding a second one. */
export async function createCheckoutSession(user: User, plan: "creator" | "pro", interval: Interval): Promise<string> {
  const customer = await ensureCustomer(user);
  const has = await stripe().subscriptions.list({ customer, status: "all", limit: 20 });
  if (has.data.some((s) => [...ACTIVE_STATUSES, "unpaid"].includes(s.status))) return createPortalSession({ ...user, stripeCustomerId: customer });
  const prices = await ensurePrices();
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: user.id,
    line_items: [{ price: prices[lookupKey(plan, interval)], quantity: 1 }],
    subscription_data: { metadata: { userId: user.id } },
    allow_promotion_codes: true,
    success_url: `${env.appUrl}/app/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.appUrl}/pricing?checkout=cancelled`,
  });
  return session.url!;
}

export async function createPortalSession(user: User): Promise<string> {
  const customer = await ensureCustomer(user);
  const configuration = await ensurePortalConfiguration();
  const s = await stripe().billingPortal.sessions.create({ customer, configuration, return_url: `${env.appUrl}/app/billing` });
  return s.url;
}

/** Normalise a Stripe subscription into our row (period dates live on items in current API versions). */
export function subscriptionRow(sub: Stripe.Subscription, userId: string) {
  const item = sub.items.data[0];
  const parsed = parseLookupKey(item?.price?.lookup_key);
  if (!parsed) return null;
  const legacy = sub as unknown as { current_period_start?: number; current_period_end?: number };
  const start = item.current_period_start ?? legacy.current_period_start ?? sub.start_date;
  const end = item.current_period_end ?? legacy.current_period_end ?? sub.start_date;
  return {
    id: sub.id,
    userId,
    status: sub.status,
    plan: parsed.plan,
    interval: parsed.interval,
    priceId: item.price.id,
    amountCents: item.price.unit_amount ?? 0,
    currentPeriodStart: new Date(start * 1000),
    currentPeriodEnd: new Date(end * 1000),
    cancelAtPeriodEnd: sub.cancel_at_period_end || !!sub.cancel_at,
    demo: false,
    updatedAt: new Date(),
  };
}

export async function upsertSubscription(row: NonNullable<ReturnType<typeof subscriptionRow>>) {
  await db.insert(schema.subscriptions).values(row).onConflictDoUpdate({ target: schema.subscriptions.id, set: { ...row, createdAt: undefined } });
}

/** Find our user for a Stripe subscription: metadata first, then the customer id. */
export async function userIdForSubscription(sub: Stripe.Subscription): Promise<string | null> {
  if (sub.metadata?.userId) return sub.metadata.userId;
  const customer = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const [u] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.stripeCustomerId, customer));
  return u?.id ?? null;
}

/** Pull the latest state from Stripe and store it (used by webhooks and the checkout return page). */
export async function syncSubscription(subscriptionId: string): Promise<string | null> {
  const sub = await stripe().subscriptions.retrieve(subscriptionId);
  const userId = await userIdForSubscription(sub);
  if (!userId) return null;
  const row = subscriptionRow(sub, userId);
  if (row) await upsertSubscription(row);
  return userId;
}
