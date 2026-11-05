import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { env } from "@/lib/env";
import { stripe, syncSubscription } from "@/lib/billing/stripe";
import { handleStripeEvent } from "@/lib/billing/webhook";
import { logActivity } from "@/lib/activity";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!env.stripeKey || !env.stripeWebhookSecret) return NextResponse.json({ error: "Stripe is not configured" }, { status: 503 });
  const sig = req.headers.get("stripe-signature");
  const raw = await req.text(); // the exact bytes are needed for signature verification
  let event;
  try {
    event = stripe().webhooks.constructEvent(raw, sig ?? "", env.stripeWebhookSecret);
  } catch (e) {
    return NextResponse.json({ error: `Invalid signature: ${(e as Error).message}` }, { status: 400 });
  }
  try {
    const outcome = await handleStripeEvent(event, {
      markProcessed: async (id, type) => (await db.insert(schema.stripeEvents).values({ id, type }).onConflictDoNothing().returning()).length > 0,
      syncSubscription,
      markCanceled: async (id) => {
        await db.update(schema.subscriptions).set({ status: "canceled", updatedAt: new Date() }).where(eq(schema.subscriptions.id, id));
      },
      log: (userId, action, detail) => logActivity(userId, action, detail),
    });
    return NextResponse.json({ received: true, outcome });
  } catch (e) {
    // Let Stripe retry: forget the event so the retry is processed.
    await db.delete(schema.stripeEvents).where(eq(schema.stripeEvents.id, event.id));
    console.error("[stripe webhook]", e);
    return NextResponse.json({ error: "handler failed" }, { status: 500 });
  }
}
