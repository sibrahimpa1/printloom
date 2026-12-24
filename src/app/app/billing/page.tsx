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
  return (
    <div className="max-w-3xl">
      {checkout === "success" && e.active && <p className="note mb-6" role="status">You are on {e.plan.name}.</p>}
      {e.pastDue && <p className="note note-alert mb-6" role="alert">Your last payment failed. Update your card to keep downloads.</p>}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="title" data-testid="current-plan">{e.plan.name}</h1>
          {current && <p className="mt-1">{formatPrice(current.amountCents)} a {current.interval}, {current.cancelAtPeriodEnd ? "ends" : "renews"} {date(current.currentPeriodEnd)}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {current && features.stripeLive && !current.demo && <form action={portalAction}><button className="btn btn-outline">Card and invoices</button></form>}
          {current?.demo && features.demoBilling && (<>
            <form action={demoCancelAction}><input type="hidden" name="mode" value={current.cancelAtPeriodEnd ? "resume" : "cancel"} /><button className="btn btn-outline">{current.cancelAtPeriodEnd ? "Keep plan" : "Cancel plan"}</button></form>
            {current.cancelAtPeriodEnd && <form action={demoCancelAction}><input type="hidden" name="mode" value="now" /><button className="btn btn-outline">End today</button></form>}
          </>)}
          <Link href="/pricing" className={`btn ${current ? "btn-outline" : "btn-primary"}`}>{current ? "Change plan" : "Upgrade"}</Link>
        </div>
      </div>
      <section className="mt-8">
        <div className="mb-2 flex flex-wrap justify-between gap-2"><h2 className="subtitle"><span data-testid="credits-left">{acc.creditsLeft}</span> of {acc.creditsTotal} credits left</h2><span className="text-muted">Resets {date(e.periodEnd)}</span></div>
        <progress className="progress" max={acc.creditsTotal || 1} value={acc.creditsLeft} aria-label="Credits left" />
      </section>
      <section className="mt-10 overflow-x-auto">
        <h2 className="subtitle mb-1">Credits used</h2>
        {usage.length ? (
          <table className="table-clean">
            <thead><tr><th>When</th><th>Product</th><th>Result</th><th className="text-right">Credits</th></tr></thead>
            <tbody>{usage.map((u) => <tr key={u.id}><td className="whitespace-nowrap">{dateTime(u.createdAt)}</td><td>{getCategory(u.categorySlug ?? "")?.name ?? u.categorySlug}</td><td className={u.status === "failed" ? "text-alert" : ""}>{USAGE[u.status] ?? u.status}</td><td className="text-right">{u.status === "failed" ? 0 : u.credits}</td></tr>)}</tbody>
          </table>
        ) : <p className="text-muted">None yet.</p>}
      </section>
    </div>
  );
}
