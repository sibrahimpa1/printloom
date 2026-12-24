import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { getAccount } from "@/lib/billing/entitlements";
import { ACTIVE_STATUSES, formatPrice } from "@/lib/billing/plans";
import { features } from "@/lib/env";
import { syncSubscription, stripe } from "@/lib/billing/stripe";
import { getCategory } from "@/lib/catalog";
import { date, dateTime } from "@/lib/time";
import { Coins } from "lucide-react";
import { Empty, PageHead, Panel } from "@/components/card";
import { portalAction, demoCancelAction } from "./actions";

export const metadata = { title: "Plan" };

const USAGE = { pending: "In progress", succeeded: "Done", failed: "Failed, refunded" } as Record<string, string>;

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
  const [subs, usage] = await Promise.all([
    db.select().from(schema.subscriptions).where(eq(schema.subscriptions.userId, user.id)).orderBy(desc(schema.subscriptions.updatedAt)).limit(5),
    db.select().from(schema.aiUsage).where(eq(schema.aiUsage.userId, user.id)).orderBy(desc(schema.aiUsage.createdAt)).limit(10),
  ]);
  const current = subs.find((s) => ACTIVE_STATUSES.includes(s.status));
  const share = Math.min(1, acc.creditsLeft / (acc.creditsTotal || 1)), round = 2 * Math.PI * 52;
  return (
    <>
      <PageHead title="Plan" />
      {checkout === "success" && e.active && <p className="note mb-5" role="status">You are on {e.plan.name}.</p>}
      {e.pastDue && <p className="note note-alert mb-5" role="alert">Your last payment failed. Update your card to keep downloads.</p>}
      <div className="mb-5 grid gap-5 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="hero flex flex-col gap-1 p-7">
          <span className="badge badge-glass self-start">Current plan</span>
          <h2 className="mt-3 text-[34px] font-semibold leading-tight tracking-tight" data-testid="current-plan">{e.plan.name}</h2>
          {current && <p>{formatPrice(current.amountCents)} a {current.interval}, {current.cancelAtPeriodEnd ? "ends" : "renews"} {date(current.currentPeriodEnd)}</p>}
          <div className="mt-auto flex flex-wrap gap-2 pt-7">
            <Link href="/pricing" className="btn btn-light">{current ? "Change plan" : "Upgrade"}</Link>
            {current && features.stripeLive && !current.demo && <form action={portalAction}><button className="btn btn-glass">Card and invoices</button></form>}
            {current?.demo && features.demoBilling && (<>
              <form action={demoCancelAction}><input type="hidden" name="mode" value={current.cancelAtPeriodEnd ? "resume" : "cancel"} /><button className="btn btn-glass">{current.cancelAtPeriodEnd ? "Keep plan" : "Cancel plan"}</button></form>
              {current.cancelAtPeriodEnd && <form action={demoCancelAction}><input type="hidden" name="mode" value="now" /><button className="btn btn-glass">End today</button></form>}
            </>)}
          </div>
        </section>
        <section className="card flex items-center gap-7 !p-7" aria-label="Credits">
          <svg viewBox="0 0 128 128" className="w-32 shrink-0" role="img" aria-label={`${acc.creditsLeft} of ${acc.creditsTotal} credits left`}>
            <defs><linearGradient id="credits" x2="1" y2="1"><stop stopColor="#7c3aed" /><stop offset="1" stopColor="#ec4899" /></linearGradient></defs>
            <circle cx="64" cy="64" r="52" fill="none" stroke="#ebe1fd" strokeWidth="13" />
            {share > 0 && <circle cx="64" cy="64" r="52" fill="none" stroke="url(#credits)" strokeWidth="13" strokeLinecap="round" strokeDasharray={`${share * round} ${round}`} transform="rotate(-90 64 64)" />}
          </svg>
          <div><h2 className="text-[13px] text-muted">Credits left</h2><p className="figure" data-testid="credits-left">{acc.creditsLeft}</p><p className="text-[13px] text-muted">of {acc.creditsTotal}, resets {date(e.periodEnd)}</p></div>
        </section>
      </div>
      <Panel icon={Coins} title="Credits used">
        {usage.length ? (
          <table className="data">
            <thead><tr><th>Product</th><th>Result</th><th className="text-right">Credits</th></tr></thead>
            <tbody>{usage.map((u) => <tr key={u.id}><td><span className="block font-semibold">{getCategory(u.categorySlug ?? "")?.name ?? u.categorySlug}</span><span className="text-[12px] text-muted">{dateTime(u.createdAt)}</span></td><td><span className={`badge ${u.status === "failed" ? "badge-alert" : u.status === "succeeded" ? "badge-ok" : "badge-brand"}`}>{USAGE[u.status] ?? u.status}</span></td><td className="text-right">{u.status === "failed" ? 0 : u.credits}</td></tr>)}</tbody>
          </table>
        ) : <Empty>None yet.</Empty>}
      </Panel>
    </>
  );
}
