import Link from "next/link";
import { DemoData } from "@/components/demo-data";
import { Logo } from "@/components/logo";
import { Mockup } from "@/components/mockup";
import { guestInvitation } from "@/lib/demo-data";
import { withSamples } from "@/lib/doc/text";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="card grid w-full max-w-md overflow-hidden !rounded-3xl !p-2 md:max-w-4xl md:grid-cols-2">
        <div className="flex flex-col p-6 md:min-h-[560px] md:p-9">
          <Link href="/" aria-label="Printloom, home" className="flex self-start rounded-xl"><Logo /></Link>
          <main className="my-auto py-8">{children}</main>
          <span className="self-start"><DemoData /></span>
        </div>
        <div aria-hidden className="hero hidden place-items-center !rounded-[18px] md:grid"><Mockup spec={withSamples(guestInvitation())} scene="post" width={250} /></div>
      </div>
    </div>
  );
}
