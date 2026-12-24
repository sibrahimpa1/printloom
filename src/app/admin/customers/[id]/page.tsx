import { notFound } from "next/navigation";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { activityLabel } from "@/lib/activity-labels";
import { getAccount } from "@/lib/billing/entitlements";
import { formatPrice } from "@/lib/billing/plans";
import { isUuid } from "@/lib/names";
import { date, dateTime } from "@/lib/time";
import { Activity, CreditCard, FileStack } from "lucide-react";
import { Figures, Status, usd } from "@/components/admin-ui";
import { Empty, PageHead, Panel } from "@/components/card";
import { grantCreditsAction, setUserFlagAction } from "../../actions";

export const metadata = { title: "Customer" };

function Flag({ userId, flag, label }: { userId: string; flag: string; label: string }) {
  return <form action={setUserFlagAction}><input type="hidden" name="userId" value={userId} /><input type="hidden" name="flag" value={flag} /><button className="btn btn-outline btn-sm">{label}</button></form>;
}

export default async function CustomerDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, id));
  if (!user) notFound();
  const p = schema.projects;
  const [acc, subs, usage, projects, acts] = await Promise.all([
    getAccount(user),
    db.select().from(schema.subscriptions).where(eq(schema.subscriptions.userId, id)).orderBy(desc(schema.subscriptions.updatedAt)),
    db.select().from(schema.aiUsage).where(eq(schema.aiUsage.userId, id)).orderBy(desc(schema.aiUsage.createdAt)).limit(15),
    db.select({ id: p.id, title: p.title, status: p.status, kind: p.kind }).from(p).where(and(eq(p.userId, id), isNull(p.deletedAt))).orderBy(desc(p.updatedAt)).limit(15),
    db.select().from(schema.activity).where(eq(schema.activity.userId, id)).orderBy(desc(schema.activity.createdAt)).limit(15),
  ]);
  return (
    <>
      <PageHead title={user.email}>
        <div className="flex gap-2"><Flag userId={id} flag={user.role === "admin" ? "user" : "admin"} label={user.role === "admin" ? "Remove admin" : "Make admin"} /><Flag userId={id} flag={user.disabled ? "enable" : "disable"} label={user.disabled ? "Enable account" : "Disable account"} /></div>
      </PageHead>
      <Figures items={[
        { label: "Plan", value: acc.entitlement.plan.name, hint: `Joined ${date(user.createdAt)}` },
        { label: "Credits left", value: acc.creditsLeft, hint: `of ${acc.creditsTotal}, ${user.bonusCredits} bonus` },
        { label: "Products", value: projects.length === 15 ? "15 or more" : projects.length },
        { label: "Recent AI cost", value: usd(usage.reduce((s, u) => s + Number(u.costUsd), 0)) },
      ]} />
      <form action={grantCreditsAction} className="card my-5 flex items-end gap-3">
        <input type="hidden" name="userId" value={id} />
        <div><label className="label" htmlFor="amount">Add bonus credits</label><input id="amount" name="amount" type="number" min={-1000} max={1000} defaultValue={10} className="input !w-32" /></div>
        <button className="btn btn-outline">Add</button>
      </form>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Panel icon={FileStack} title="Products"><table className="data"><tbody>{projects.map((x) => <tr key={x.id}><td>{x.title}</td><td className="capitalize">{x.kind}</td><td><Status status={x.status} /></td></tr>)}</tbody></table>{!projects.length && <Empty>None yet.</Empty>}</Panel>
        <Panel icon={CreditCard} title="Subscriptions"><table className="data"><tbody>{subs.map((s) => <tr key={s.id}><td className="capitalize">{s.plan}</td><td>{formatPrice(s.amountCents)} a {s.interval}</td><td><Status status={s.status} /></td></tr>)}</tbody></table>{!subs.length && <Empty>None yet.</Empty>}</Panel>
        <Panel icon={Activity} title="Activity"><table className="data"><tbody>{acts.map((a) => <tr key={a.id}><td className="whitespace-nowrap text-muted">{dateTime(a.createdAt)}</td><td>{activityLabel(a.action)}</td></tr>)}</tbody></table></Panel>
      </div>
    </>
  );
}
