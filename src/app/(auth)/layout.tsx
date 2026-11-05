import Link from "next/link";
import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Link href="/"><Logo /></Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">{children}</div>
      </div>
      <div className="relative hidden overflow-hidden bg-ink lg:block">
        <div className="absolute inset-0 opacity-30" style={{ backgroundImage: "repeating-linear-gradient(90deg, #5b4bdb 0 3px, transparent 3px 46px), repeating-linear-gradient(0deg, #ff7a59 0 2px, transparent 2px 46px)" }} />
        <div className="relative flex h-full flex-col justify-end p-14 text-white">
          <p className="display text-4xl leading-tight">“I launched a planner shop in a weekend. Printloom wrote the content, I tweaked the colours, and the Excel budget actually calculates.”</p>
          <p className="mt-6 text-sm text-white/60">What we want every Printloom customer to say.</p>
        </div>
      </div>
    </div>
  );
}
