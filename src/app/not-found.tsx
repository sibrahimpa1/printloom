import Link from "next/link";
import { headers } from "next/headers";
import { Logo } from "@/components/logo";

export default async function NotFound() {
  await headers(); // rendered per request, so its scripts carry the page's nonce
  return (
    <div className="grid min-h-dvh place-items-center p-4">
      <main className="card grid w-full max-w-md justify-items-center gap-6 !py-14 text-center"><Logo /><h1 className="title">Page not found</h1><Link href="/app" className="btn btn-primary">Products</Link></main>
    </div>
  );
}
