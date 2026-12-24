import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { formatPrice } from "@/lib/billing/plans";
import { date } from "@/lib/time";
import { Choices } from "@/components/choices";
import { PageTitle, Status } from "@/components/admin-ui";

export const metadata = { title: "Subscriptions" };

export default async function Subscriptions({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "" } = await searchParams;
  const s = schema.subscriptions;
  const rows = await db.select({ s, email: schema.users.email }).from(s).innerJoin(schema.users, eq(schema.users.id, s.userId)).where(status ? eq(s.status, status) : undefined).orderBy(desc(s.updatedAt)).limit(200);
  return (
    <>
      <PageTitle title="Subscriptions"><Choices label="Status" value={status} options={[["", "All"], ["active", "Active"], ["past_due", "Past due"], ["canceled", "Cancelled"]].map(([value, label]) => ({ value, label, href: value ? `?status=${value}` : "?" }))} /></PageTitle>
      <div className="overflow-x-auto">
        <table className="table-clean">
          <thead><tr><th>Customer</th><th>Plan</th><th>Price</th><th>Status</th><th>Next</th><th>Paid through</th></tr></thead>
          <tbody>
            {rows.map(({ s: x, email }) => (
              <tr key={x.id}>
                <td><Link className="font-semibold hover:underline" href={`/admin/customers/${x.userId}`}>{email}</Link></td>
                <td className="capitalize">{x.plan}</td>
                <td>{formatPrice(x.amountCents)} a {x.interval}</td>
                <td><Status status={x.status} /></td>
                <td className="whitespace-nowrap">{x.cancelAtPeriodEnd || x.status === "canceled" ? "Ends" : "Renews"} {date(x.currentPeriodEnd)}</td>
                <td>{x.demo ? "Simulated" : "Stripe"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p className="mt-4 text-muted">None yet.</p>}
    </>
  );
}
