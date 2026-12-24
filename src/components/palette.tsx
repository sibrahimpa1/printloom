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

export function Palette({ admin }: { admin: boolean }) {
  const path = usePathname();
  const here = (href: string) => (href === "/app" ? path === "/app" || path.startsWith("/app/projects") : path.startsWith(href));
  return (
    <nav aria-label="Main" className="on-ink palette md:w-[84px] md:flex-col">
      {(admin ? [...ITEMS, ADMIN] : ITEMS).map((n) => (
        <Link key={n.href} href={n.href} aria-current={here(n.href) ? "page" : undefined} className="flex-1 !px-0.5 md:flex-none"><n.icon size={18} aria-hidden />{n.label}</Link>
      ))}
    </nav>
  );
}
