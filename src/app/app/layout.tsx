import Link from "next/link";
import { LayoutDashboard, Plus, LayoutTemplate, CreditCard, UserRound, Shield, LogOut } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getAccount } from "@/lib/billing/entitlements";
import { Logo } from "@/components/logo";
import { logoutAction } from "@/app/(auth)/actions";
import { features } from "@/lib/env";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const acc = await getAccount(user);
  const pct = acc.creditsTotal ? Math.round((acc.creditsLeft / acc.creditsTotal) * 100) : 0;
  const nav = [
    { href: "/app", label: "Dashboard", icon: LayoutDashboard },
    { href: "/app/new", label: "Create", icon: Plus },
    { href: "/app/templates", label: "Templates", icon: LayoutTemplate },
    { href: "/app/billing", label: "Plan & billing", icon: CreditCard },
    { href: "/app/account", label: "Account", icon: UserRound },
    ...(user.role === "admin" ? [{ href: "/admin", label: "Admin", icon: Shield }] : []),
  ];
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-white/60 px-3 py-5 md:flex">
        <Link href="/app" className="px-2"><Logo size={26} /></Link>
        <nav className="mt-8 flex flex-col gap-0.5">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-ink-2 hover:bg-black/5">
              <n.icon size={17} /> {n.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto space-y-3">
          <div className="rounded-xl border border-line bg-white p-3">
            <div className="flex items-center justify-between text-xs font-semibold"><span>{acc.entitlement.plan.name} plan</span><span className="text-muted">{acc.creditsLeft}/{acc.creditsTotal} credits</span></div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#eee9e1]"><div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} /></div>
            {!acc.entitlement.active && <Link href="/pricing" className="btn btn-primary btn-sm mt-3 w-full">Upgrade</Link>}
          </div>
          {(!features.aiLive || !features.stripeLive) && (
            <p className="rounded-lg bg-coral-50 px-3 py-2 text-[11px] leading-snug text-[#9a3b22]">
              {!features.aiLive && <>AI runs in <b>demo mode</b> (no Claude key). </>}
              {!features.stripeLive && <>Billing is <b>simulated</b> (no Stripe key).</>}
            </p>
          )}
          <form action={logoutAction}><button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted hover:bg-black/5"><LogOut size={16} /> Log out</button></form>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between border-b border-line bg-white/60 px-4 py-3 md:hidden">
          <Link href="/app"><Logo size={22} /></Link>
          <div className="flex gap-1">{nav.slice(0, 4).map((n) => <Link key={n.href} href={n.href} className="btn btn-ghost btn-sm"><n.icon size={16} /></Link>)}</div>
        </div>
        {children}
      </div>
    </div>
  );
}
