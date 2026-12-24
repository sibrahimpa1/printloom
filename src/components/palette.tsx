"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CreditCard, FileStack, LayoutTemplate, Shield, SquarePen, UserRound } from "lucide-react";

const ITEMS = [
  { href: "/app", label: "Products", icon: FileStack },
  { href: "/app/new", label: "New", icon: SquarePen },
  { href: "/app/templates", label: "Templates", icon: LayoutTemplate },
  { href: "/app/billing", label: "Plan", icon: CreditCard },
  { href: "/app/account", label: "Account", icon: UserRound },
];
const ADMIN = { href: "/admin", label: "Admin", icon: Shield };

export function Palette({ admin, account = true }: { admin: boolean; account?: boolean }) {
  const path = usePathname();
  const here = (href: string) => (href === "/app" ? path === "/app" || path.startsWith("/app/projects") : path.startsWith(href));
  const items = account ? ITEMS : ITEMS.slice(0, 3);
  return (
    <nav aria-label="Main" className="on-ink palette md:w-[84px] md:flex-col">
      {(admin ? [...items, ADMIN] : items).map((n) => (
        <Link key={n.href} href={n.href} aria-current={here(n.href) ? "page" : undefined} className="flex-1 !px-0.5 md:flex-none"><n.icon size={18} aria-hidden />{n.label}</Link>
      ))}
    </nav>
  );
}
