"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [["/admin", "Overview"], ["/admin/customers", "Customers"], ["/admin/subscriptions", "Subscriptions"], ["/admin/templates", "Templates"], ["/admin/categories", "Categories"], ["/admin/usage", "Usage"], ["/admin/activity", "Activity"]];

export function AdminNav() {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  useEffect(() => nav.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" }), [path]);
  return (
    <nav ref={nav} aria-label="Admin" className="-mx-1 mb-5 overflow-x-auto p-1 [scrollbar-width:none]">
      <div className="seg !max-w-none">{PAGES.map(([href, label]) => <Link key={href} href={href} aria-current={(href === "/admin" ? path === href : path.startsWith(href)) ? "page" : undefined}>{label}</Link>)}</div>
    </nav>
  );
}
