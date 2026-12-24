import Link from "next/link";
import { getUser } from "@/lib/auth/session";
import { DemoData } from "./demo-data";
import { Logo } from "./logo";

export async function SiteHeader() {
  const user = await getUser();
  return (
    <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-4">
      <span className="flex items-center gap-4"><Link href="/" aria-label="Printloom, home"><Logo /></Link><DemoData /></span>
      <nav aria-label="Main" className="flex flex-wrap items-center gap-1">
        <Link className="btn btn-ghost btn-sm" href="/templates">Templates</Link>
        <Link className="btn btn-ghost btn-sm" href="/pricing">Pricing</Link>
        {user ? <Link className="btn btn-primary btn-sm" href="/app">Products</Link> : (<>
          <Link className="btn btn-ghost btn-sm" href="/login">Log in</Link>
          <Link className="btn btn-primary btn-sm" href="/signup">Start free</Link>
        </>)}
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return <footer className="mx-auto max-w-6xl px-5 py-8 text-[13px] text-muted"><span>Printloom</span></footer>;
}
