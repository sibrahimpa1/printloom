import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getAccount } from "@/lib/billing/entitlements";
import { DemoData } from "./demo-data";
import { Logo } from "./logo";
import { Palette } from "./palette";

export async function AppShell({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const { creditsLeft } = await getAccount(user);
  return (
    <div className="min-h-dvh">
      <header className="flex h-14 items-center justify-between gap-4 px-4 md:px-6">
        <Link href="/app" aria-label="Printloom, products"><Logo /></Link>
        <span className="flex items-center gap-4 text-[13px]"><DemoData /><Link href="/app/billing" className="tabular-nums hover:underline">{creditsLeft} {creditsLeft === 1 ? "credit" : "credits"}</Link></span>
      </header>
      <div className="flex flex-col md:flex-row">
        <div className="sticky top-0 z-30 bg-white p-2 md:top-3 md:self-start md:bg-transparent md:p-3 md:pr-0"><Palette admin={user.role === "admin"} /></div>
        <main className="min-w-0 flex-1 px-4 pb-16 pt-4 md:px-8 md:pt-3">{children}</main>
      </div>
    </div>
  );
}
