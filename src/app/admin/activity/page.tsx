import Link from "next/link";
import { desc, eq, like } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { PageTitle } from "@/components/admin-ui";

export const metadata = { title: "Activity · Admin" };

const FILTERS = ["", "auth.", "project.", "billing.", "template.", "admin.", "google."];

export default async function AdminActivity({ searchParams }: { searchParams: Promise<{ type?: string; page?: string }> }) {
  const { type = "", page = "1" } = await searchParams;
  const pageNo = Math.max(1, Number(page) || 1);
  const rows = await db.select({ a: schema.activity, email: schema.users.email }).from(schema.activity).leftJoin(schema.users, eq(schema.users.id, schema.activity.userId)).where(type ? like(schema.activity.action, `${type}%`) : undefined).orderBy(desc(schema.activity.createdAt)).limit(100).offset((pageNo - 1) * 100);
  return (
    <>
      <PageTitle title="Activity" sub="Audit log of sign-ins, generations, exports, billing and admin changes.">
        <div className="flex flex-wrap gap-1 rounded-full border border-line bg-white p-1 text-xs font-semibold">
          {FILTERS.map((f) => <Link key={f} href={f ? `?type=${f}` : "?"} className={`rounded-full px-3 py-1 ${type === f ? "bg-ink text-white" : "text-ink-2"}`}>{f ? f.replace(".", "") : "all"}</Link>)}
        </div>
      </PageTitle>
      <div className="card overflow-x-auto">
        <table className="table-clean">
          <thead><tr><th>Time</th><th>Action</th><th>User</th><th>Details</th><th>IP</th></tr></thead>
          <tbody>
            {rows.map(({ a, email }) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap text-muted">{a.createdAt.toLocaleString("en-US", { dateStyle: "short", timeStyle: "medium" })}</td>
                <td className="font-mono text-xs">{a.action}</td>
                <td>{email ? <Link className="hover:text-brand" href={`/admin/customers/${a.userId}`}>{email}</Link> : "—"}</td>
                <td className="max-w-md truncate font-mono text-[11px] text-muted">{a.detail ? JSON.stringify(a.detail) : ""}</td>
                <td className="text-xs text-muted">{a.ip ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex gap-2">
        {pageNo > 1 && <Link className="btn btn-outline btn-sm" href={`?type=${type}&page=${pageNo - 1}`}>Newer</Link>}
        {rows.length === 100 && <Link className="btn btn-outline btn-sm" href={`?type=${type}&page=${pageNo + 1}`}>Older</Link>}
      </div>
    </>
  );
}
