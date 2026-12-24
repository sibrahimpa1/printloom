import { desc, eq, gte, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { Bot, ChartColumn, Shapes, Users } from "lucide-react";
import { BarSeries, Figures, usd } from "@/components/admin-ui";
import { Empty, PageHead, Panel } from "@/components/card";
import { getCategory } from "@/lib/catalog";
import { daysAgo } from "@/lib/time";

export const metadata = { title: "Usage" };

export default async function AdminUsage() {
  const since = daysAgo(30);
  const u = schema.aiUsage;
  const [[tot], daily, byModel, byCat, topUsers] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int`, credits: sql<number>`coalesce(sum(${u.credits}) filter (where ${u.status} <> 'failed'),0)::int`, inT: sql<number>`coalesce(sum(${u.inputTokens}),0)::int`, outT: sql<number>`coalesce(sum(${u.outputTokens}),0)::int`, cost: sql<number>`coalesce(sum(${u.costUsd}),0)::float`, ms: sql<number>`coalesce(avg(${u.durationMs}),0)::int`, failed: sql<number>`count(*) filter (where ${u.status}='failed')::int` }).from(u).where(gte(u.createdAt, since)),
    db.execute<{ day: string; cost: number }>(sql`select to_char(d, 'FMDD Mon') as day, coalesce((select sum(cost_usd)::float from ai_usage where created_at >= d and created_at < d + interval '1 day'),0) as cost from generate_series(date_trunc('day', now()) - interval '29 days', date_trunc('day', now()), interval '1 day') d`),
    db.select({ model: u.model, n: sql<number>`count(*)::int`, cost: sql<number>`coalesce(sum(${u.costUsd}),0)::float`, outT: sql<number>`coalesce(sum(${u.outputTokens}),0)::int` }).from(u).where(gte(u.createdAt, since)).groupBy(u.model).orderBy(desc(sql`count(*)`)),
    db.select({ cat: u.categorySlug, n: sql<number>`count(*)::int`, cost: sql<number>`coalesce(sum(${u.costUsd}),0)::float` }).from(u).where(gte(u.createdAt, since)).groupBy(u.categorySlug).orderBy(desc(sql`count(*)`)).limit(12),
    db.select({ email: schema.users.email, n: sql<number>`count(*)::int`, credits: sql<number>`coalesce(sum(${u.credits}),0)::int`, cost: sql<number>`coalesce(sum(${u.costUsd}),0)::float` }).from(u).innerJoin(schema.users, eq(schema.users.id, u.userId)).where(gte(u.createdAt, since)).groupBy(schema.users.email).orderBy(desc(sql`sum(${u.costUsd})`)).limit(10),
  ]);
  const list = (rows: { name: string | null; n: number; cost: number }[]) => (rows.length ? <table className="data"><tbody>{rows.map((r) => <tr key={r.name ?? "none"}><td className="max-w-48 truncate">{r.name ?? "In progress"}</td><td className="text-right">{r.n}</td><td className="text-right">{usd(r.cost)}</td></tr>)}</tbody></table> : <Empty>None yet.</Empty>);
  return (
    <>
      <PageHead title="Usage, 30 days" />
      <Figures items={[
        { label: "Products made", value: tot.n, hint: `${tot.failed} failed, ${(tot.ms / 1000).toFixed(1)} s on average` },
        { label: "Credits used", value: tot.credits },
        { label: "Tokens in and out", value: `${(tot.inT / 1000).toFixed(1)}k, ${(tot.outT / 1000).toFixed(1)}k` },
        { label: "AI cost", value: usd(tot.cost), hint: tot.n ? `${usd(tot.cost / tot.n)} each` : undefined },
      ]} />
      <Panel icon={ChartColumn} title="AI cost per day" className="my-5"><BarSeries title="AI cost per day" data={[...daily].map((d) => ({ label: d.day, value: d.cost }))} format={usd} /></Panel>
      <div className="grid items-start gap-5 lg:grid-cols-3">
        <Panel icon={Bot} title="Models">{list(byModel.map((m) => ({ name: m.model === "demo" ? "Sample content" : m.model, n: m.n, cost: m.cost })))}</Panel>
        <Panel icon={Shapes} title="Categories">{list(byCat.map((c) => ({ name: getCategory(c.cat ?? "")?.name ?? c.cat, n: c.n, cost: c.cost })))}</Panel>
        <Panel icon={Users} title="Customers">{list(topUsers.map((t) => ({ name: t.email, n: t.n, cost: t.cost })))}</Panel>
      </div>
    </>
  );
}
