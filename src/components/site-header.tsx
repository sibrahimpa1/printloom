import Link from "next/link";
import { LayoutTemplate, LogIn, Tag } from "lucide-react";
import { getUser } from "@/lib/auth/session";
import { DemoData } from "./demo-data";
import { Logo } from "./logo";

export async function SiteHeader() {
  const user = await getUser();
  return (
    <div className="sticky top-0 z-30 mx-auto max-w-[1248px] px-3 pt-3 md:px-6">
      <header className="bar !static">
        <Link href="/" aria-label="Printloom, home" className="flex rounded-xl"><Logo /></Link>
        <nav aria-label="Main" className="nav">
          <Link href="/templates"><LayoutTemplate size={18} aria-hidden />Templates</Link>
          <Link href="/pricing"><Tag size={18} aria-hidden />Pricing</Link>
          {!user && <Link href="/login"><LogIn size={18} aria-hidden />Log in</Link>}
        </nav>
        <Link className="btn btn-primary max-md:ml-auto" href={user ? "/app" : "/signup"}>{user ? "Products" : "Start free"}</Link>
      </header>
    </div>
  );
}

export function SiteFooter() {
  return <footer className="mx-auto flex max-w-[1200px] items-center justify-between px-5 pb-28 pt-4 text-[13px] text-muted md:pb-10"><span>Printloom</span><DemoData /></footer>;
}
