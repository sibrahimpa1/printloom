import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { formatPrice } from "@/lib/billing/plans";
import { PageTitle, StatusChip } from "@/components/admin-ui";

export const metadata = { title: "Subscriptions · Admin" };

export default async function Subscriptions({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const rows = await db.select({ s: schema.subscriptions, email: schema.users.email }).from(schema.subscriptions).innerJoin(schema.users, eq(schema.users.id, schema.subscriptions.userId)).where(status ? eq(schema.subscriptions.status, status) : undefined).orderBy(desc(schema.subscriptions.updatedAt)).limit(200);
  return (
    <>
      <PageTitle title="Subscriptions" sub="Synced from Stripe webhooks (or demo billing).">
        <div className="flex gap-1 rounded-full border border-line bg-white p-1 text-sm font-semibold">
          {["", "active", "past_due", "canceled"].map((s) => <Link key={s} href={s ? `?status=${s}` : "?"} className={`rounded-full px-3 py-1 ${(status ?? "") === s ? "bg-ink text-white" : "text-ink-2"}`}>{s || "All"}</Link>)}
        </div>
      </PageTitle>
      <div className="card overflow-x-auto">
        <table className="table-clean">
          <thead><tr><th>Customer</th><th>Plan</th><th>Price</th><th>Status</th><th>Period end</th><th>Renews?</th><th>Source</th><th>ID</th></tr></thead>
          <tbody>
            {rows.map(({ s, email }) => (
              <tr key={s.id}>
                <td><Link className="font-semibold hover:text-brand" href={`/admin/customers/${s.userId}`}>{email}</Link></td>
                <td className="capitalize">{s.plan} · {s.interval}ly</td>
                <td>{formatPrice(s.amountCents)}</td>
                <td><StatusChip status={s.status} /></td>
                <td>{s.currentPeriodEnd.toLocaleDateString("en-US", { dateStyle: "medium" })}</td>
                <td>{s.cancelAtPeriodEnd ? "Cancels" : "Yes"}</td>
                <td>{s.demo ? "demo" : "Stripe"}</td>
                <td className="font-mono text-xs text-muted">{s.id.slice(0, 24)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="text-center text-muted">No subscriptions yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
