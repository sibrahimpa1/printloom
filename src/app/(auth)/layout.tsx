import Link from "next/link";
import { DemoData } from "@/components/demo-data";
import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="dots flex min-h-dvh flex-col items-center justify-center gap-6 px-4 py-10">
      <div className="sheet w-full max-w-sm p-7">
        <Link href="/" aria-label="Printloom, home"><Logo /></Link>
        <main className="mt-8">{children}</main>
      </div>
      <DemoData />
    </div>
  );
}
