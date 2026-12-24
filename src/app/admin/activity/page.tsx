import Link from "next/link";
import { desc, eq, like } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { activityLabel } from "@/lib/activity-labels";
import { dateTime } from "@/lib/time";
import { Choices } from "@/components/choices";
import { Activity } from "lucide-react";
import { Empty, PageHead, Panel } from "@/components/card";

export const metadata = { title: "Activity" };

const FILTERS = [["", "All"], ["auth.", "Sign-in"], ["project.", "Products"], ["batch.", "Runs"], ["billing.", "Billing"], ["template.", "Templates"], ["admin.", "Admin"], ["google.", "Google"]];

export default async function AdminActivity({ searchParams }: { searchParams: Promise<{ type?: string; page?: string }> }) {
  const { type: t, page = "1" } = await searchParams;
  const type = FILTERS.some(([f]) => f === t) ? t! : "";
  const pageNo = Math.max(1, Math.trunc(Number(page)) || 1);
  const rows = await db.select({ a: schema.activity, email: schema.users.email }).from(schema.activity).leftJoin(schema.users, eq(schema.users.id, schema.activity.userId)).where(type ? like(schema.activity.action, `${type}%`) : undefined).orderBy(desc(schema.activity.createdAt)).limit(100).offset((pageNo - 1) * 100);
  return (
    <>
      <PageHead title="Activity"><Choices label="Show" value={type} options={FILTERS.map(([value, label]) => ({ value, label, href: value ? `?type=${value}` : "?" }))} /></PageHead>
      <Panel icon={Activity} title="What happened">
        <table className="data">
          <thead><tr><th>When</th><th>What</th><th>Who</th><th>Details</th></tr></thead>
          <tbody>
            {rows.map(({ a, email }) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap text-muted">{dateTime(a.createdAt)}</td>
                <td>{activityLabel(a.action)}</td>
                <td>{email ? <Link className="font-medium hover:text-brand-600" href={`/admin/customers/${a.userId}`}>{email}</Link> : <span className="text-muted">Unknown</span>}</td>
                <td className="max-w-md truncate text-[13px] text-muted">{Object.entries(a.detail ?? {}).map(([k, v]) => `${k} ${typeof v === "object" ? JSON.stringify(v) : v}`).join(", ")}{a.ip ? ` from ${a.ip}` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <Empty>Nothing here.</Empty>}
      </Panel>
      <div className="mt-4 flex gap-2">
        {pageNo > 1 && <Link className="btn btn-outline btn-sm" href={`?type=${type}&page=${pageNo - 1}`}>Newer</Link>}
        {rows.length === 100 && <Link className="btn btn-outline btn-sm" href={`?type=${type}&page=${pageNo + 1}`}>Older</Link>}
      </div>
    </>
  );
}
