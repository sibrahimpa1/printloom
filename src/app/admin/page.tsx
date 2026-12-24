import Link from "next/link";
import { desc, gte, sql, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { activityLabel } from "@/lib/activity-labels";
import { Activity, ChartColumn, Plug } from "lucide-react";
import { BarSeries, Figures, usd } from "@/components/admin-ui";
import { PageHead, Panel } from "@/components/card";
import { features } from "@/lib/env";
import { dateTime, daysAgo } from "@/lib/time";

export const metadata = { title: "Admin" };

export default async function AdminOverview() {
  const since30 = daysAgo(30);
  const [[users], [newUsers], subs, [gen], [exp], daily, recent] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(schema.users),
    db.select({ n: sql<number>`count(*)::int` }).from(schema.users).where(gte(schema.users.createdAt, since30)),
    db.select().from(schema.subscriptions).where(sql`${schema.subscriptions.status} in ('active','trialing','past_due')`),
    db.select({ n: sql<number>`count(*)::int`, cost: sql<number>`coalesce(sum(${schema.aiUsage.costUsd}),0)::float`, failed: sql<number>`count(*) filter (where ${schema.aiUsage.status} = 'failed')::int` }).from(schema.aiUsage).where(gte(schema.aiUsage.createdAt, since30)),
    db.select({ n: sql<number>`count(*)::int` }).from(schema.exportsLog).where(gte(schema.exportsLog.createdAt, since30)),
    db.execute<{ day: string; n: number }>(sql`select to_char(d, 'FMDD Mon') as day, (select count(*)::int from ai_usage where created_at >= d and created_at < d + interval '1 day') as n from generate_series(date_trunc('day', now()) - interval '29 days', date_trunc('day', now()), interval '1 day') d`),
    db.select({ a: schema.activity, email: schema.users.email }).from(schema.activity).leftJoin(schema.users, eq(schema.users.id, schema.activity.userId)).orderBy(desc(schema.activity.createdAt)).limit(8),
  ]);
  const mrr = subs.reduce((s, x) => s + (x.interval === "year" ? x.amountCents / 12 : x.amountCents), 0) / 100;
  const on = (plan: string) => subs.filter((s) => s.plan === plan).length;
  const services = [["AI", features.aiLive ? "Claude" : "Sample content"], ["Billing", features.stripeLive ? "Stripe" : features.demoBilling ? "Simulated" : "Off"], ["Google Sheets", features.googleLive ? "On" : "Off"]];
  return (
    <>
      <PageHead title="Overview" />
      <Figures items={[
        { label: "Monthly revenue", value: usd(mrr), hint: `${on("creator")} Creator, ${on("pro")} Pro` },
        { label: "Customers", value: users.n, hint: `${newUsers.n} new in 30 days` },
        { label: "Products made, 30 days", value: gen.n, hint: `${gen.failed} failed` },
        { label: "AI cost, 30 days", value: usd(gen.cost), hint: `${exp.n} downloads` },
      ]} />
      <Panel icon={ChartColumn} title="Products made per day" className="my-5"><BarSeries title="Products made per day" data={[...daily].map((d) => ({ label: d.day, value: d.n }))} /></Panel>
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_320px]">
        <Panel icon={Activity} title="Activity" end={<Link href="/admin/activity" className="btn btn-outline btn-sm">All</Link>}>
          <table className="data"><tbody>{recent.map(({ a, email }) => <tr key={a.id}><td className="whitespace-nowrap text-muted">{dateTime(a.createdAt)}</td><td>{activityLabel(a.action)}</td><td>{email}</td></tr>)}</tbody></table>
        </Panel>
        <Panel icon={Plug} title="Services"><table className="data"><tbody>{services.map(([name, state]) => <tr key={name}><td>{name}</td><td className="text-right"><span className={`badge ${state === "Off" ? "" : "badge-brand"}`}>{state}</span></td></tr>)}</tbody></table></Panel>
      </div>
    </>
  );
}
