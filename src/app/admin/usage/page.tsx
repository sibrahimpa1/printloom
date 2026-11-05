import { desc, eq, gte, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { Kpi, PageTitle, BarSeries, usd } from "@/components/admin-ui";
import { daysAgo } from "@/lib/time";

export const metadata = { title: "AI usage · Admin" };

export default async function AdminUsage() {
  const since = daysAgo(30);
  const u = schema.aiUsage;
  const [[tot], daily, byModel, byCat, topUsers] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int`, credits: sql<number>`coalesce(sum(${u.credits}) filter (where ${u.status} <> 'failed'),0)::int`, inT: sql<number>`coalesce(sum(${u.inputTokens}),0)::int`, outT: sql<number>`coalesce(sum(${u.outputTokens}),0)::int`, cost: sql<number>`coalesce(sum(${u.costUsd}),0)::float`, ms: sql<number>`coalesce(avg(${u.durationMs}),0)::int`, failed: sql<number>`count(*) filter (where ${u.status}='failed')::int` }).from(u).where(gte(u.createdAt, since)),
    db.execute<{ day: string; cost: number }>(sql`select to_char(d, 'Mon DD') as day, coalesce((select sum(cost_usd)::float from ai_usage where created_at >= d and created_at < d + interval '1 day'),0) as cost from generate_series(date_trunc('day', now()) - interval '29 days', date_trunc('day', now()), interval '1 day') d`),
    db.select({ model: u.model, n: sql<number>`count(*)::int`, cost: sql<number>`coalesce(sum(${u.costUsd}),0)::float`, outT: sql<number>`coalesce(sum(${u.outputTokens}),0)::int` }).from(u).where(gte(u.createdAt, since)).groupBy(u.model).orderBy(desc(sql`count(*)`)),
    db.select({ cat: u.categorySlug, n: sql<number>`count(*)::int`, cost: sql<number>`coalesce(sum(${u.costUsd}),0)::float` }).from(u).where(gte(u.createdAt, since)).groupBy(u.categorySlug).orderBy(desc(sql`count(*)`)).limit(12),
    db.select({ email: schema.users.email, n: sql<number>`count(*)::int`, credits: sql<number>`coalesce(sum(${u.credits}),0)::int`, cost: sql<number>`coalesce(sum(${u.costUsd}),0)::float` }).from(u).innerJoin(schema.users, eq(schema.users.id, u.userId)).where(gte(u.createdAt, since)).groupBy(schema.users.email).orderBy(desc(sql`sum(${u.costUsd})`)).limit(10),
  ]);
  return (
    <>
      <PageTitle title="AI usage & costs" sub="Last 30 days. Costs are computed from token usage at Claude API list prices." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Generations" value={tot.n} hint={`${tot.failed} failed · avg ${(tot.ms / 1000).toFixed(1)}s`} />
        <Kpi label="Credits consumed" value={tot.credits} />
        <Kpi label="Tokens" value={`${(tot.inT / 1000).toFixed(1)}k / ${(tot.outT / 1000).toFixed(1)}k`} hint="input / output" />
        <Kpi label="AI cost" value={usd(tot.cost)} hint={tot.n ? `${usd(tot.cost / tot.n)} per generation` : undefined} />
      </div>
      <div className="card mt-6 p-5"><p className="mb-4 font-semibold">Daily AI cost</p><BarSeries data={[...daily].map((d) => ({ label: d.day, value: d.cost }))} format={usd} color="#ff7a59" /></div>
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <div className="card overflow-hidden"><p className="border-b border-line px-5 py-3 font-semibold">By model</p><table className="table-clean"><tbody>{byModel.map((m) => <tr key={m.model ?? "pending"}><td className="font-mono text-xs">{m.model ?? "pending"}</td><td className="text-right">{m.n}</td><td className="text-right">{usd(m.cost)}</td></tr>)}</tbody></table></div>
        <div className="card overflow-hidden"><p className="border-b border-line px-5 py-3 font-semibold">By category</p><table className="table-clean"><tbody>{byCat.map((c) => <tr key={c.cat ?? "?"}><td>{c.cat}</td><td className="text-right">{c.n}</td><td className="text-right">{usd(c.cost)}</td></tr>)}</tbody></table></div>
        <div className="card overflow-hidden"><p className="border-b border-line px-5 py-3 font-semibold">Top customers by cost</p><table className="table-clean"><tbody>{topUsers.map((t) => <tr key={t.email}><td className="truncate">{t.email}</td><td className="text-right">{t.credits} cr</td><td className="text-right">{usd(t.cost)}</td></tr>)}</tbody></table></div>
      </div>
    </>
  );
}
