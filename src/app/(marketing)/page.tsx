import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { ArrowRight, Check, FileSpreadsheet, FileText, Palette, Sparkles, Wand2, Download } from "lucide-react";
import { db, schema } from "@/lib/db";
import { DocThumb, SheetThumb } from "@/components/thumbs";
import type { DocSpec } from "@/lib/doc/types";
import type { SheetSpec } from "@/lib/sheet/types";
import { CategoryIcon } from "@/components/category-icon";

export const dynamic = "force-dynamic";

export default async function Home() {
  const featured = await db.select().from(schema.templates).where(and(eq(schema.templates.published, true), eq(schema.templates.featured, true))).orderBy(asc(schema.templates.createdAt)).limit(8);
  const cats = await db.select().from(schema.categories).where(eq(schema.categories.enabled, true)).orderBy(asc(schema.categories.sortOrder));
  const docs = featured.filter((t) => t.kind === "document");
  const sheets = featured.filter((t) => t.kind === "spreadsheet");
  return (
    <>
      <section className="relative overflow-hidden">
        <div className="absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_60%_at_70%_0%,#e7e3ff_0%,transparent_70%),radial-gradient(40%_50%_at_10%_10%,#ffe5dc_0%,transparent_70%)]" />
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-16 lg:grid-cols-[1.05fr_1fr] lg:pt-24">
          <div>
            <span className="chip bg-brand-50 text-brand"><Sparkles size={13} /> AI studio for printable & digital products</span>
            <h1 className="display mt-5 text-5xl font-semibold leading-[1.05] sm:text-6xl">Make products people <span className="text-brand">actually buy.</span></h1>
            <p className="mt-5 max-w-xl text-lg text-ink-2">Printloom writes and designs planners, e-books, workbooks, calendars and invitations — and builds spreadsheets with real formulas and charts. Edit everything, then export to PDF, Word, Excel or Google Sheets.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link className="btn btn-primary px-5 py-3 text-base" href="/signup">Create your first product <ArrowRight size={16} /></Link>
              <Link className="btn btn-outline px-5 py-3 text-base" href="/templates">Browse templates</Link>
            </div>
            <ul className="mt-8 grid gap-2 text-sm text-ink-2 sm:grid-cols-2">
              {["22 product types, 10 design styles", "Working Excel formulas & charts", "Beginner-friendly editor, autosaves", "Commercial license on paid plans"].map((t) => (
                <li key={t} className="flex items-center gap-2"><Check size={16} className="text-mint" /> {t}</li>
              ))}
            </ul>
          </div>
          <div className="relative h-[460px]">
            {docs[0] && <div className="absolute left-0 top-6 -rotate-6"><DocThumb spec={docs[0].spec as DocSpec} width={230} /></div>}
            {docs[1] && <div className="absolute left-[30%] top-0 z-10 rotate-2"><DocThumb spec={docs[1].spec as DocSpec} page={2} width={250} /></div>}
            {sheets[0] && <div className="absolute bottom-0 right-0 z-20 rotate-3"><SheetThumb spec={sheets[0].spec as SheetSpec} width={260} /></div>}
          </div>
        </div>
      </section>

      <section id="products" className="mx-auto max-w-6xl px-5 py-16">
        <div className="max-w-2xl">
          <h2 className="display text-4xl font-semibold">{cats.length} product types. One studio.</h2>
          <p className="mt-3 text-ink-2">Pick a category, describe your niche and audience, choose a style. Claude writes structured content that becomes a real, printable layout — not a wall of text.</p>
        </div>
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {cats.map((c) => (
            <div key={c.slug} className="card flex items-start gap-3 p-4">
              <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${c.kind === "spreadsheet" ? "bg-mint-50 text-mint" : "bg-brand-50 text-brand"}`}><CategoryIcon name={c.icon} size={18} /></span>
              <div>
                <p className="font-semibold">{c.name}</p>
                <p className="text-xs text-muted">{c.description}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-ink py-20 text-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 md:grid-cols-4">
          {[
            { icon: Wand2, t: "Describe it", d: "Topic, niche, audience, tone and page count." },
            { icon: Sparkles, t: "Generate", d: "Claude drafts structured pages in the background — keep working meanwhile." },
            { icon: Palette, t: "Make it yours", d: "Edit text, colours, fonts, layout, images and cells with live preview." },
            { icon: Download, t: "Export & sell", d: "Print-ready PDF, Word, Excel, or open it straight in Google Sheets." },
          ].map((s, i) => (
            <div key={s.t}>
              <span className="text-sm text-white/40">0{i + 1}</span>
              <s.icon className="mt-3 text-coral" />
              <h3 className="mt-3 text-lg font-semibold">{s.t}</h3>
              <p className="mt-1 text-sm text-white/60">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="spreadsheets" className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 lg:grid-cols-2">
        <div className="flex flex-wrap justify-center gap-5">
          {sheets.slice(0, 2).map((t) => <SheetThumb key={t.id} spec={t.spec as SheetSpec} width={250} />)}
        </div>
        <div>
          <span className="chip bg-mint-50 text-mint"><FileSpreadsheet size={13} /> Spreadsheet generator</span>
          <h2 className="display mt-4 text-4xl font-semibold">Spreadsheets that calculate. Really.</h2>
          <p className="mt-3 text-ink-2">Budget planners, debt payoff trackers, savings goals, business dashboards, habit trackers and invoices — generated as native .xlsx files with live formulas, multiple linked sheets, drop-down validation, conditional formatting and native charts.</p>
          <ul className="mt-6 space-y-2 text-sm">
            {["Every formula verified against LibreOffice in CI", "Edit cells in the browser with instant recalculation", "One click to convert into your own Google Drive"].map((t) => <li key={t} className="flex gap-2"><Check size={18} className="text-mint" />{t}</li>)}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-20">
        <div className="card flex flex-col items-center gap-6 bg-gradient-to-br from-white to-brand-50 p-10 text-center">
          <FileText className="text-brand" />
          <h2 className="display text-3xl font-semibold">Start free. Upgrade when you&apos;re ready to sell.</h2>
          <p className="max-w-xl text-ink-2">Free accounts get 3 AI credits a month and the full editor. Creator and Pro unlock downloads, Google Sheets, premium templates and a commercial license.</p>
          <div className="flex gap-3">
            <Link className="btn btn-primary" href="/signup">Create free account</Link>
            <Link className="btn btn-outline" href="/pricing">See pricing</Link>
          </div>
        </div>
      </section>
    </>
  );
}
