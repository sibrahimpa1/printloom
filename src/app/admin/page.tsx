import Link from "next/link";
import { desc, gte, sql, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { Kpi, PageTitle, BarSeries, usd } from "@/components/admin-ui";
import { features } from "@/lib/env";
import { daysAgo } from "@/lib/time";

export const metadata = { title: "Admin" };

export default async function AdminOverview() {
  const since30 = daysAgo(30);
  const [[users], [newUsers], subs, [gen], [exp], daily, recent] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(schema.users),
    db.select({ n: sql<number>`count(*)::int` }).from(schema.users).where(gte(schema.users.createdAt, since30)),
    db.select().from(schema.subscriptions).where(sql`${schema.subscriptions.status} in ('active','trialing','past_due')`),
    db.select({ n: sql<number>`count(*)::int`, cost: sql<number>`coalesce(sum(${schema.aiUsage.costUsd}),0)::float`, failed: sql<number>`count(*) filter (where ${schema.aiUsage.status} = 'failed')::int` }).from(schema.aiUsage).where(gte(schema.aiUsage.createdAt, since30)),
    db.select({ n: sql<number>`count(*)::int` }).from(schema.exportsLog).where(gte(schema.exportsLog.createdAt, since30)),
    db.execute<{ day: string; n: number }>(sql`select to_char(d, 'Mon DD') as day, (select count(*)::int from ai_usage where created_at >= d and created_at < d + interval '1 day') as n from generate_series(date_trunc('day', now()) - interval '29 days', date_trunc('day', now()), interval '1 day') d`),
    db.select({ a: schema.activity, email: schema.users.email }).from(schema.activity).leftJoin(schema.users, eq(schema.users.id, schema.activity.userId)).orderBy(desc(schema.activity.createdAt)).limit(10),
  ]);
  const mrr = subs.reduce((s, x) => s + (x.interval === "year" ? x.amountCents / 12 : x.amountCents), 0) / 100;
  const byPlan = { creator: subs.filter((s) => s.plan === "creator").length, pro: subs.filter((s) => s.plan === "pro").length };
  return (
    <>
      <PageTitle title="Overview" sub={`AI: ${features.aiLive ? "Claude (live)" : "demo mode"} · Billing: ${features.stripeLive ? "Stripe (test/live per key)" : "demo"} · Google: ${features.googleLive ? "configured" : "not configured"}`} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="MRR" value={usd(mrr)} hint={`${subs.length} active subscriptions`} />
        <Kpi label="Customers" value={users.n} hint={`+${newUsers.n} in the last 30 days`} />
        <Kpi label="Generations (30d)" value={gen.n} hint={`${gen.failed} failed (refunded)`} />
        <Kpi label="AI cost (30d)" value={usd(gen.cost)} hint={`${exp.n} downloads`} />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <div className="card p-5 lg:col-span-2">
          <p className="mb-4 font-semibold">Generations per day</p>
          <BarSeries data={[...daily].map((d) => ({ label: d.day, value: d.n }))} />
        </div>
        <div className="card p-5">
          <p className="mb-4 font-semibold">Plans</p>
          {[["Creator", byPlan.creator, "#5b4bdb"], ["Pro", byPlan.pro, "#ff7a59"], ["Free", Math.max(0, users.n - subs.length), "#cfc9be"]].map(([l, n, c]) => (
            <div key={l as string} className="mb-3">
              <div className="flex justify-between text-sm"><span>{l}</span><b>{n}</b></div>
              <div className="mt-1 h-2 rounded-full bg-[#f1ede6]"><div className="h-full rounded-full" style={{ width: `${users.n ? ((n as number) / users.n) * 100 : 0}%`, background: c as string }} /></div>
            </div>
          ))}
        </div>
      </div>
      <div className="card mt-6 overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-3"><p className="font-semibold">Recent activity</p><Link href="/admin/activity" className="text-sm font-semibold text-brand">View all</Link></div>
        <table className="table-clean">
          <tbody>{recent.map(({ a, email }) => <tr key={a.id}><td className="w-44 text-muted">{a.createdAt.toLocaleString("en-US", { dateStyle: "short", timeStyle: "short" })}</td><td className="font-mono text-xs">{a.action}</td><td>{email ?? "—"}</td></tr>)}</tbody>
        </table>
      </div>
    </>
  );
}
