import Link from "next/link";
import { Logo } from "./logo";
import { MainNav } from "./main-nav";

/** Frame around every page of the app except the editor. `tools` sits at the end of the bar. */
export function Shell({ tools, admin = false, account = true, children }: { tools: React.ReactNode; admin?: boolean; account?: boolean; children: React.ReactNode }) {
  return (
    <div className="mx-auto min-h-dvh max-w-[1440px] px-3 pb-28 pt-3 md:px-6 md:pb-12">
      <header className="bar">
        <Link href="/app" aria-label="Printloom, products" className="flex rounded-xl"><Logo /></Link>
        <MainNav admin={admin} account={account} />
        <span className="flex items-center gap-3 text-[13px] max-md:ml-auto">{tools}</span>
      </header>
      <main className="px-1 pt-6">{children}</main>
    </div>
  );
}
