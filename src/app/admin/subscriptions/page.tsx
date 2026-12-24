import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { formatPrice } from "@/lib/billing/plans";
import { date } from "@/lib/time";
import { Choices } from "@/components/choices";
import { CreditCard } from "lucide-react";
import { Status } from "@/components/admin-ui";
import { Empty, PageHead, Panel } from "@/components/card";

export const metadata = { title: "Subscriptions" };

export default async function Subscriptions({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "" } = await searchParams;
  const s = schema.subscriptions;
  const rows = await db.select({ s, email: schema.users.email }).from(s).innerJoin(schema.users, eq(schema.users.id, s.userId)).where(status ? eq(s.status, status) : undefined).orderBy(desc(s.updatedAt)).limit(200);
  return (
    <>
      <PageHead title="Subscriptions"><Choices label="Status" value={status} options={[["", "All"], ["active", "Active"], ["past_due", "Past due"], ["canceled", "Cancelled"]].map(([value, label]) => ({ value, label, href: value ? `?status=${value}` : "?" }))} /></PageHead>
      <Panel icon={CreditCard} title="Paid plans">
        <table className="data">
          <thead><tr><th>Customer</th><th>Plan</th><th>Price</th><th>Status</th><th>Next</th><th>Paid through</th></tr></thead>
          <tbody>
            {rows.map(({ s: x, email }) => (
              <tr key={x.id}>
                <td><Link className="font-semibold hover:text-brand-600" href={`/admin/customers/${x.userId}`}>{email}</Link></td>
                <td className="capitalize">{x.plan}</td>
                <td>{formatPrice(x.amountCents)} a {x.interval}</td>
                <td><Status status={x.status} /></td>
                <td className="whitespace-nowrap">{x.cancelAtPeriodEnd || x.status === "canceled" ? "Ends" : "Renews"} {date(x.currentPeriodEnd)}</td>
                <td>{x.demo ? "Simulated" : "Stripe"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <Empty>None yet.</Empty>}
      </Panel>
    </>
  );
}
