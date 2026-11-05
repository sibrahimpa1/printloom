import Link from "next/link";
import { desc, ilike, or, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { PageTitle, StatusChip } from "@/components/admin-ui";

export const metadata = { title: "Customers · Admin" };

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const { q = "", page = "1" } = await searchParams;
  const pageNo = Math.max(1, Number(page) || 1);
  const where = q ? or(ilike(schema.users.email, `%${q}%`), ilike(schema.users.name, `%${q}%`)) : undefined;
  // Correlated subqueries reference the outer table explicitly ("users"."id"): Drizzle would
  // otherwise render a bare "id", which Postgres binds to the subquery's own table.
  const rows = await db
    .select({
      u: schema.users,
      plan: sql<string | null>`(select plan from subscriptions s where s.user_id = "users"."id" and s.status in ('active','trialing','past_due') order by updated_at desc limit 1)`,
      status: sql<string | null>`(select status from subscriptions s where s.user_id = "users"."id" order by updated_at desc limit 1)`,
      projects: sql<number>`(select count(*)::int from projects p where p.user_id = "users"."id")`,
      credits30: sql<number>`(select coalesce(sum(credits),0)::int from ai_usage a where a.user_id = "users"."id" and a.status <> 'failed' and a.created_at > now() - interval '30 days')`,
    })
    .from(schema.users)
    .where(where)
    .orderBy(desc(schema.users.createdAt))
    .limit(50)
    .offset((pageNo - 1) * 50);
  return (
    <>
      <PageTitle title="Customers" sub="Everyone with a Printloom account.">
        <form className="flex gap-2"><input name="q" defaultValue={q} className="input w-64" placeholder="Search email or name" /><button className="btn btn-dark">Search</button></form>
      </PageTitle>
      <div className="card overflow-x-auto">
        <table className="table-clean">
          <thead><tr><th>Customer</th><th>Plan</th><th>Subscription</th><th className="text-right">Products</th><th className="text-right">Credits (30d)</th><th>Joined</th><th>Last seen</th></tr></thead>
          <tbody>
            {rows.map(({ u, plan, status, projects, credits30 }) => (
              <tr key={u.id}>
                <td><Link className="font-semibold hover:text-brand" href={`/admin/customers/${u.id}`}>{u.email}</Link><div className="text-xs text-muted">{u.name}{u.role === "admin" && " · admin"}{u.disabled && " · disabled"}</div></td>
                <td className="capitalize">{plan ?? "free"}</td>
                <td>{status ? <StatusChip status={status} /> : <span className="text-muted">—</span>}</td>
                <td className="text-right">{projects}</td>
                <td className="text-right">{credits30}</td>
                <td>{u.createdAt.toLocaleDateString("en-US", { dateStyle: "medium" })}</td>
                <td className="text-muted">{u.lastSeenAt?.toLocaleDateString("en-US", { dateStyle: "medium" }) ?? "—"}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={7} className="text-center text-muted">No customers found.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex gap-2">
        {pageNo > 1 && <Link className="btn btn-outline btn-sm" href={`?q=${q}&page=${pageNo - 1}`}>Previous</Link>}
        {rows.length === 50 && <Link className="btn btn-outline btn-sm" href={`?q=${q}&page=${pageNo + 1}`}>Next</Link>}
      </div>
    </>
  );
}
