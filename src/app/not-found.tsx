import Link from "next/link";
import { headers } from "next/headers";
import { Logo } from "@/components/logo";

export default async function NotFound() {
  await headers(); // rendered per request, so its scripts carry the page's nonce
  return (
    <div className="dots grid min-h-dvh place-items-center p-4">
      <main className="sheet w-full max-w-sm p-7"><Logo /><h1 className="title mb-5 mt-8">Page not found</h1><Link href="/app" className="btn btn-primary">Products</Link></main>
    </div>
  );
}
