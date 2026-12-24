import Link from "next/link";
import { desc, ilike, or, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { contains } from "@/lib/http";
import { date } from "@/lib/time";
import { Search, Users } from "lucide-react";
import { Status } from "@/components/admin-ui";
import { Empty, PageHead, Panel } from "@/components/card";

export const metadata = { title: "Customers" };

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const { q = "", page = "1" } = await searchParams;
  const pageNo = Math.max(1, Math.trunc(Number(page)) || 1);
  const where = q ? or(ilike(schema.users.email, contains(q)), ilike(schema.users.name, contains(q))) : undefined;
  // Correlated subqueries reference the outer table explicitly ("users"."id"): Drizzle would
  // otherwise render a bare "id", which Postgres binds to the subquery's own table.
  const rows = await db
    .select({
      u: schema.users,
      plan: sql<string | null>`(select plan from subscriptions s where s.user_id = "users"."id" and s.status in ('active','trialing','past_due') order by updated_at desc limit 1)`,
      status: sql<string | null>`(select status from subscriptions s where s.user_id = "users"."id" order by updated_at desc limit 1)`,
      projects: sql<number>`(select count(*)::int from projects p where p.user_id = "users"."id" and p.deleted_at is null)`,
      credits30: sql<number>`(select coalesce(sum(credits),0)::int from ai_usage a where a.user_id = "users"."id" and a.status <> 'failed' and a.created_at > now() - interval '30 days')`,
    })
    .from(schema.users).where(where).orderBy(desc(schema.users.createdAt)).limit(50).offset((pageNo - 1) * 50);
  const link = (p: number) => `?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;
  return (
    <>
      <PageHead title="Customers" />
      <Panel icon={Users} title="All customers" end={<form className="relative"><Search size={17} className="pointer-events-none absolute left-3.5 top-[11px] text-muted" aria-hidden /><input type="search" name="q" defaultValue={q} className="input !w-60 !pl-10" placeholder="Email or name" aria-label="Search customers" /></form>}>
        <table className="data">
          <thead><tr><th>Customer</th><th>Plan</th><th>Subscription</th><th className="text-right">Products</th><th className="text-right">Credits, 30 days</th><th>Joined</th><th>Last seen</th></tr></thead>
          <tbody>
            {rows.map(({ u, plan, status, projects, credits30 }) => (
              <tr key={u.id}>
                <td><Link className="font-semibold hover:text-brand-600" href={`/admin/customers/${u.id}`}>{u.email}</Link><div className="text-[13px] text-muted">{[u.name, u.role === "admin" && "admin", u.disabled && "disabled"].filter(Boolean).join(", ")}</div></td>
                <td><span className={`badge capitalize ${plan ? "badge-brand" : ""}`}>{plan ?? "free"}</span></td>
                <td>{status ? <Status status={status} /> : <span className="text-muted">None</span>}</td>
                <td className="text-right">{projects}</td>
                <td className="text-right">{credits30}</td>
                <td className="whitespace-nowrap">{date(u.createdAt)}</td>
                <td className="whitespace-nowrap text-muted">{u.lastSeenAt ? date(u.lastSeenAt) : "Never"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <Empty>Nobody matches.</Empty>}
      </Panel>
      <div className="mt-4 flex gap-2">
        {pageNo > 1 && <Link className="btn btn-outline btn-sm" href={link(pageNo - 1)}>Newer</Link>}
        {rows.length === 50 && <Link className="btn btn-outline btn-sm" href={link(pageNo + 1)}>Older</Link>}
      </div>
    </>
  );
}
