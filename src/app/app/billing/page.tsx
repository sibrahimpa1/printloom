import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { CheckCircle2 } from "lucide-react";
import { db, schema } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { getAccount } from "@/lib/billing/entitlements";
import { formatPrice } from "@/lib/billing/plans";
import { features } from "@/lib/env";
import { syncSubscription, stripe } from "@/lib/billing/stripe";
import { portalAction, demoCancelAction } from "./actions";

export const metadata = { title: "Plan & billing" };

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ checkout?: string; session_id?: string }> }) {
  const user = await requireUser();
  const { checkout, session_id } = await searchParams;
  // Don't wait for the webhook: confirm the Checkout Session directly on return.
  if (session_id && features.stripeLive) {
    const s = await stripe().checkout.sessions.retrieve(session_id).catch(() => null);
    if (s?.client_reference_id === user.id && typeof s.subscription === "string") await syncSubscription(s.subscription);
  }
  const acc = await getAccount(user);
  const e = acc.entitlement;
  const subs = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.userId, user.id)).orderBy(desc(schema.subscriptions.updatedAt)).limit(5);
  const current = subs.find((s) => ["active", "trialing", "past_due"].includes(s.status));
  const usage = await db.select().from(schema.aiUsage).where(eq(schema.aiUsage.userId, user.id)).orderBy(desc(schema.aiUsage.createdAt)).limit(10);

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-5 py-8 md:px-8">
      <h1 className="display text-3xl font-semibold">Plan & billing</h1>
      {checkout === "success" && e.active && (
        <div className="flex items-center gap-3 rounded-xl border border-mint/30 bg-mint-50 p-4 text-sm"><CheckCircle2 className="text-mint" /> Welcome to {e.plan.name}! Downloads and Google Sheets are now unlocked.</div>
      )}
      <div className="card grid gap-6 p-6 md:grid-cols-2">
        <div>
          <p className="text-sm text-muted">Current plan</p>
          <p className="display text-3xl font-semibold" data-testid="current-plan">{e.plan.name}</p>
          {current ? (
            <p className="mt-1 text-sm text-ink-2">
              {formatPrice(current.amountCents)} / {current.interval} · status <b>{current.status}</b>{current.demo && " (demo)"}<br />
              {current.cancelAtPeriodEnd ? "Cancels" : "Renews"} on {current.currentPeriodEnd.toLocaleDateString("en-US", { dateStyle: "medium" })}
            </p>
          ) : <p className="mt-1 text-sm text-ink-2">Preview & edit for free. Upgrade to download and sell.</p>}
          {e.pastDue && <p className="mt-2 rounded-lg bg-coral-50 px-3 py-2 text-sm">Your last payment failed. Update your card to keep access.</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            {current ? (
              features.stripeLive && !current.demo ? <form action={portalAction}><button className="btn btn-dark">Manage subscription</button></form> : null
            ) : <Link href="/pricing" className="btn btn-primary">Upgrade</Link>}
            {current && <Link href="/pricing" className="btn btn-outline">Change plan</Link>}
          </div>
        </div>
        <div>
          <p className="text-sm text-muted">AI credits this month</p>
          <p className="display text-3xl font-semibold" data-testid="credits-left">{acc.creditsLeft} <span className="text-base text-muted">/ {acc.creditsTotal} left</span></p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#eee9e1]"><div className="h-full bg-brand" style={{ width: `${acc.creditsTotal ? (acc.creditsUsed / acc.creditsTotal) * 100 : 0}%` }} /></div>
          <p className="mt-2 text-xs text-muted">Resets {e.periodEnd.toLocaleDateString("en-US", { dateStyle: "medium" })}.</p>
        </div>
      </div>

      {current?.demo && (
        <div id="manage" className="card space-y-3 p-6">
          <p className="font-semibold">Demo subscription controls</p>
          <p className="text-sm text-muted">Stripe isn&apos;t configured, so this simulates what the Stripe Customer Portal does.</p>
          <div className="flex flex-wrap gap-2">
            <form action={demoCancelAction}><input type="hidden" name="mode" value={current.cancelAtPeriodEnd ? "resume" : "cancel"} /><button className="btn btn-outline btn-sm">{current.cancelAtPeriodEnd ? "Resume subscription" : "Cancel at period end"}</button></form>
            <form action={demoCancelAction}><input type="hidden" name="mode" value="now" /><button className="btn btn-outline btn-sm">End now (simulate expiry)</button></form>
          </div>
        </div>
      )}

      <div className="card overflow-hidden">
        <p className="border-b border-line px-5 py-3 font-semibold">Recent AI usage</p>
        <table className="table-clean">
          <thead><tr><th>When</th><th>Type</th><th>Status</th><th className="text-right">Credits</th></tr></thead>
          <tbody>
            {usage.map((u) => <tr key={u.id}><td>{u.createdAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</td><td>{u.categorySlug}</td><td><span className={`chip ${u.status === "succeeded" ? "bg-mint-50 text-mint" : u.status === "failed" ? "bg-coral-50 text-[#b4462b]" : "bg-brand-50 text-brand"}`}>{u.status === "failed" ? "failed · refunded" : u.status}</span></td><td className="text-right">{u.status === "failed" ? 0 : u.credits}</td></tr>)}
            {!usage.length && <tr><td colSpan={4} className="text-center text-muted">No generations yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
