import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { DocThumb, SheetThumb } from "@/components/thumbs";
import { withSamples } from "@/lib/doc/text";
import type { DocSpec } from "@/lib/doc/types";
import type { SheetSpec } from "@/lib/sheet/types";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [featured, cats] = await Promise.all([
    db.select().from(schema.templates).where(and(eq(schema.templates.published, true), eq(schema.templates.featured, true))).orderBy(asc(schema.templates.createdAt)).limit(12),
    db.select().from(schema.categories).where(eq(schema.categories.enabled, true)).orderBy(asc(schema.categories.sortOrder)),
  ]);
  const docs = featured.filter((t) => t.kind === "document").slice(0, 4);
  const sheet = featured.find((t) => t.kind === "spreadsheet");
  return (
    <>
      <section className="mx-auto max-w-6xl px-5 pb-12 pt-10 md:pt-16">
        <h1 className="max-w-4xl font-display text-[40px] leading-[1.05] text-brand md:text-[60px]">Printables and spreadsheets, ready for press</h1>
        <p className="mt-5 max-w-xl text-lg">Write a brief or pick a template. Check it for print, then make a copy for every customer.</p>
        <div className="mt-6 flex flex-wrap gap-3"><Link href="/signup" className="btn btn-primary">Start free</Link><Link href="/templates" className="btn btn-outline">See templates</Link></div>
      </section>
      <div className="dots border-y-[1.5px] border-brand">
        <div className="mx-auto flex max-w-6xl items-end gap-8 overflow-x-auto px-5 py-10">
          {docs.map((t) => <div key={t.id} className="shrink-0"><DocThumb spec={withSamples(t.spec as DocSpec)} width={184} /></div>)}
          {sheet && <div className="shrink-0"><SheetThumb spec={sheet.spec as SheetSpec} width={226} /></div>}
        </div>
      </div>
      <section className="mx-auto grid max-w-6xl gap-x-12 gap-y-8 px-5 py-12 md:grid-cols-2">
        {([["document", "Documents"], ["spreadsheet", "Spreadsheets"]] as const).map(([kind, title]) => (
          <div key={kind}>
            <h2 className="mb-2 font-display text-2xl">{title}</h2>
            <p className="max-w-lg leading-7">{cats.filter((c) => c.kind === kind).map((c) => c.name).join(", ")}</p>
          </div>
        ))}
      </section>
    </>
  );
}
