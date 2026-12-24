import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { env } from "@/lib/env";
import { stripe, syncSubscription } from "@/lib/billing/stripe";
import { handleStripeEvent } from "@/lib/billing/webhook";
import { claimStripeEvent, markStripeEventProcessed, releaseStripeEvent } from "@/lib/billing/events";
import { logActivity } from "@/lib/activity";
import { BodyTooLargeError, readBody } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!env.stripeKey || !env.stripeWebhookSecret) return NextResponse.json({ error: "Stripe is not configured" }, { status: 503 });
  let event;
  try {
    const raw = await readBody(req, 1_000_000); // the exact bytes are needed for signature verification
    event = stripe().webhooks.constructEvent(raw, req.headers.get("stripe-signature") ?? "", env.stripeWebhookSecret);
  } catch (e) {
    if (e instanceof BodyTooLargeError) return NextResponse.json({ error: "Too large" }, { status: 413 });
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }
  try {
    const outcome = await handleStripeEvent(event, {
      claim: claimStripeEvent,
      markProcessed: markStripeEventProcessed,
      syncSubscription,
      markCanceled: async (id) => {
        await db.update(schema.subscriptions).set({ status: "canceled", updatedAt: new Date() }).where(eq(schema.subscriptions.id, id));
      },
      log: (userId, action, detail) => logActivity(userId, action, detail),
    });
    // "busy" must not be acknowledged: if the other handler dies, Stripe has to send the event again.
    return NextResponse.json({ received: outcome !== "busy", outcome }, { status: outcome === "busy" ? 409 : 200 });
  } catch (e) {
    await releaseStripeEvent(event.id).catch(() => {});
    console.error("[stripe webhook]", (e as Error).message);
    return NextResponse.json({ error: "handler failed" }, { status: 500 });
  }
}
