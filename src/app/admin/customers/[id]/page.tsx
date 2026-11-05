import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getAccount } from "@/lib/billing/entitlements";
import { formatPrice } from "@/lib/billing/plans";
import { Kpi, PageTitle, StatusChip, usd } from "@/components/admin-ui";
import { grantCreditsAction, setUserFlagAction } from "../../actions";

export default async function CustomerDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, id));
  if (!user) notFound();
  const [acc, subs, usage, projects, acts] = await Promise.all([
    getAccount(user),
    db.select().from(schema.subscriptions).where(eq(schema.subscriptions.userId, id)).orderBy(desc(schema.subscriptions.updatedAt)),
    db.select().from(schema.aiUsage).where(eq(schema.aiUsage.userId, id)).orderBy(desc(schema.aiUsage.createdAt)).limit(15),
    db.select({ id: schema.projects.id, title: schema.projects.title, status: schema.projects.status, kind: schema.projects.kind, updatedAt: schema.projects.updatedAt }).from(schema.projects).where(eq(schema.projects.userId, id)).orderBy(desc(schema.projects.updatedAt)).limit(15),
    db.select().from(schema.activity).where(eq(schema.activity.userId, id)).orderBy(desc(schema.activity.createdAt)).limit(15),
  ]);
  const cost = usage.reduce((s, u) => s + Number(u.costUsd), 0);
  return (
    <>
      <PageTitle title={user.email} sub={`${user.name || "No name"} · joined ${user.createdAt.toLocaleDateString("en-US", { dateStyle: "medium" })}${user.stripeCustomerId ? ` · Stripe ${user.stripeCustomerId}` : ""}`}>
        <div className="flex gap-2">
          <form action={setUserFlagAction}><input type="hidden" name="userId" value={user.id} /><input type="hidden" name="flag" value={user.role === "admin" ? "user" : "admin"} /><button className="btn btn-outline btn-sm">{user.role === "admin" ? "Remove admin" : "Make admin"}</button></form>
          <form action={setUserFlagAction}><input type="hidden" name="userId" value={user.id} /><input type="hidden" name="flag" value={user.disabled ? "enable" : "disable"} /><button className="btn btn-outline btn-sm">{user.disabled ? "Enable account" : "Disable account"}</button></form>
        </div>
      </PageTitle>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Plan" value={acc.entitlement.plan.name} hint={acc.entitlement.active ? `${acc.entitlement.status} · ${acc.entitlement.interval}` : "no active subscription"} />
        <Kpi label="Credits left" value={`${acc.creditsLeft}/${acc.creditsTotal}`} hint={`incl. ${user.bonusCredits} bonus`} />
        <Kpi label="Products" value={projects.length} />
        <Kpi label="AI cost (recent)" value={usd(cost)} />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <p className="mb-3 font-semibold">Grant bonus credits</p>
          <form action={grantCreditsAction} className="flex gap-2"><input type="hidden" name="userId" value={user.id} /><input name="amount" type="number" defaultValue={10} className="input w-28" /><button className="btn btn-dark">Apply</button></form>
          <p className="mt-2 text-xs text-muted">Negative numbers remove bonus credits. Every change is logged.</p>
        </div>
        <div className="card overflow-hidden">
          <p className="border-b border-line px-5 py-3 font-semibold">Subscriptions</p>
          <table className="table-clean"><tbody>
            {subs.map((s) => <tr key={s.id}><td className="font-mono text-xs">{s.id.slice(0, 22)}</td><td className="capitalize">{s.plan} / {s.interval}</td><td>{formatPrice(s.amountCents)}</td><td><StatusChip status={s.status} /></td></tr>)}
            {!subs.length && <tr><td className="text-muted">None</td></tr>}
          </tbody></table>
        </div>
        <div className="card overflow-hidden">
          <p className="border-b border-line px-5 py-3 font-semibold">Products</p>
          <table className="table-clean"><tbody>{projects.map((p) => <tr key={p.id}><td>{p.title}</td><td>{p.kind}</td><td><StatusChip status={p.status} /></td></tr>)}</tbody></table>
        </div>
        <div className="card overflow-hidden">
          <p className="border-b border-line px-5 py-3 font-semibold">Activity</p>
          <table className="table-clean"><tbody>{acts.map((a) => <tr key={a.id}><td className="text-muted">{a.createdAt.toLocaleString("en-US", { dateStyle: "short", timeStyle: "short" })}</td><td className="font-mono text-xs">{a.action}</td></tr>)}</tbody></table>
        </div>
      </div>
    </>
  );
}
