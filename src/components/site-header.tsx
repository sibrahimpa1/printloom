import Link from "next/link";
import { Logo } from "./logo";
import { getUser } from "@/lib/auth/session";

export async function SiteHeader() {
  const user = await getUser();
  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-cream/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
        <Link href="/"><Logo /></Link>
        <nav className="hidden items-center gap-1 text-sm font-medium text-ink-2 md:flex">
          <Link className="btn btn-ghost" href="/#products">Products</Link>
          <Link className="btn btn-ghost" href="/#spreadsheets">Spreadsheets</Link>
          <Link className="btn btn-ghost" href="/templates">Templates</Link>
          <Link className="btn btn-ghost" href="/pricing">Pricing</Link>
        </nav>
        <div className="flex items-center gap-2">
          {user ? (
            <Link className="btn btn-dark" href="/app">Open studio</Link>
          ) : (
            <>
              <Link className="btn btn-ghost" href="/login">Log in</Link>
              <Link className="btn btn-primary" href="/signup">Start free</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-cream">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 text-sm text-muted md:flex-row md:items-center md:justify-between">
        <Logo size={22} />
        <div className="flex flex-wrap gap-5">
          <Link href="/pricing">Pricing</Link>
          <Link href="/templates">Templates</Link>
          <Link href="/signup">Create account</Link>
        </div>
        <p>© {new Date().getFullYear()} Printloom. Made for creators.</p>
      </div>
    </footer>
  );
}
