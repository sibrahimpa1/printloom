import Link from "next/link";
import { Activity, BarChart3, CreditCard, FolderTree, LayoutDashboard, LayoutTemplate, Users, ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/auth/session";
import { Logo } from "@/components/logo";

const NAV = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/customers", label: "Customers", icon: Users },
  { href: "/admin/subscriptions", label: "Subscriptions", icon: CreditCard },
  { href: "/admin/templates", label: "Templates", icon: LayoutTemplate },
  { href: "/admin/categories", label: "Categories", icon: FolderTree },
  { href: "/admin/usage", label: "AI usage & costs", icon: BarChart3 },
  { href: "/admin/activity", label: "Activity", icon: Activity },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col bg-ink px-3 py-5 text-white md:flex">
        <Link href="/admin" className="px-2"><Logo size={24} dark /></Link>
        <p className="mt-1 px-2 text-[11px] font-semibold uppercase tracking-widest text-coral">Admin</p>
        <nav className="mt-6 flex flex-col gap-0.5">
          {NAV.map((n) => <Link key={n.href} href={n.href} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-white/75 hover:bg-white/10 hover:text-white"><n.icon size={16} />{n.label}</Link>)}
        </nav>
        <Link href="/app" className="mt-auto flex items-center gap-2 px-3 py-2 text-sm text-white/60 hover:text-white"><ArrowLeft size={15} /> Back to studio</Link>
      </aside>
      <div className="min-w-0 flex-1">
        <div className="flex gap-1 overflow-x-auto border-b border-line bg-ink px-3 py-2 md:hidden">{NAV.map((n) => <Link key={n.href} href={n.href} className="whitespace-nowrap rounded px-2 py-1 text-xs text-white/80">{n.label}</Link>)}</div>
        <div className="mx-auto max-w-7xl px-5 py-8 md:px-8">{children}</div>
      </div>
    </div>
  );
}
