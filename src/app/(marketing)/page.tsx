import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { ArrowRight, FileText, Table2 } from "lucide-react";
import { db, schema } from "@/lib/db";
import { Panel } from "@/components/card";
import { Laptop, Mockup, sceneFor } from "@/components/mockup";
import { SheetThumb } from "@/components/thumbs";
import { withSamples } from "@/lib/doc/text";
import type { DocSpec } from "@/lib/doc/types";
import type { SheetSpec } from "@/lib/sheet/types";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [featured, cats] = await Promise.all([
    db.select().from(schema.templates).where(and(eq(schema.templates.published, true), eq(schema.templates.featured, true))).orderBy(asc(schema.templates.createdAt)).limit(12),
    db.select().from(schema.categories).where(eq(schema.categories.enabled, true)).orderBy(asc(schema.categories.sortOrder)),
  ]);
  const docs = featured.filter((t) => t.kind === "document").sort((a, b) => Number(b.categorySlug === "invitation") - Number(a.categorySlug === "invitation")).slice(0, 3);
  const sheet = featured.find((t) => t.kind === "spreadsheet");
  return (
    <div className="mx-auto max-w-[1248px] space-y-5 px-3 py-5 md:px-6">
      <section className="hero overflow-hidden px-6 pt-10 text-center md:px-12 md:pt-16">
        <h1 className="mx-auto max-w-3xl text-[36px] font-semibold leading-[1.08] tracking-[-.035em] md:text-[56px]">Printables and spreadsheets, ready for press</h1>
        <p className="mx-auto mt-5 max-w-xl text-[17px]">Write a brief or pick a template. Check it for print, then make a copy for every customer.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3"><Link href="/signup" className="btn btn-light">Start free<ArrowRight size={16} aria-hidden /></Link><Link href="/templates" className="btn btn-glass">See templates</Link></div>
        <div aria-hidden className="mt-12 flex h-[250px] items-start justify-center gap-10 md:h-[290px] lg:gap-14">
          {docs.slice(1).map((t) => <div key={t.id} className="mt-8 max-md:hidden"><Mockup spec={withSamples(t.spec as DocSpec)} scene={sceneFor(t.categorySlug)} width={184} /></div>)}
          {docs[0] && <Mockup spec={withSamples(docs[0].spec as DocSpec)} scene={sceneFor(docs[0].categorySlug)} width={210} />}
          {sheet && <div className="mt-10 max-xl:hidden"><Laptop><span className="block [zoom:1.35]"><SheetThumb spec={sheet.spec as SheetSpec} width={190} /></span></Laptop></div>}
        </div>
      </section>
      <div className="grid gap-5 md:grid-cols-2">
        {([["document", "Documents", FileText], ["spreadsheet", "Spreadsheets", Table2]] as const).map(([kind, title, icon]) => (
          <Panel key={kind} icon={icon} title={title}><ul className="flex flex-wrap gap-2 p-6">{cats.filter((c) => c.kind === kind).map((c) => <li key={c.slug} className="badge !min-h-8 !px-3.5 !text-[13px]">{c.name}</li>)}</ul></Panel>
        ))}
      </div>
    </div>
  );
}
