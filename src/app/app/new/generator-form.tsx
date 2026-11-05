"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { generateAction } from "./actions";
import { CategoryIcon } from "@/components/category-icon";
import { STYLE_PRESETS } from "@/lib/doc/themes";
import { NICHES, AUDIENCES } from "@/lib/catalog";
import { creditsFor } from "@/lib/ai/pricing";

interface Cat { slug: string; name: string; kind: "document" | "spreadsheet"; description: string; icon: string; defaultPages: number }

export function GeneratorForm({ categories, maxPages, creditsLeft, initialCategory }: { categories: Cat[]; maxPages: number; creditsLeft: number; initialCategory?: string }) {
  const [state, action, pending] = useActionState(generateAction, {});
  const [slug, setSlug] = useState(initialCategory && categories.some((c) => c.slug === initialCategory) ? initialCategory : categories[0]?.slug);
  const cat = categories.find((c) => c.slug === slug)!;
  const [pages, setPages] = useState(Math.min(cat?.defaultPages ?? 6, maxPages));
  const [style, setStyle] = useState("minimal");
  const cost = useMemo(() => creditsFor(cat?.kind ?? "document", pages), [cat, pages]);
  const docs = categories.filter((c) => c.kind === "document");
  const sheets = categories.filter((c) => c.kind === "spreadsheet");

  const pick = (c: Cat) => {
    setSlug(c.slug);
    setPages(Math.min(c.defaultPages, maxPages));
  };

  const CatButton = ({ c }: { c: Cat }) => (
    <button type="button" onClick={() => pick(c)} className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition ${slug === c.slug ? "border-brand bg-brand-50 text-ink ring-2 ring-brand/20" : "border-line bg-white hover:border-[#cfc9be]"}`}>
      <CategoryIcon name={c.icon} size={16} className={c.kind === "spreadsheet" ? "text-mint" : "text-brand"} />
      <span className="font-medium">{c.name}</span>
    </button>
  );

  return (
    <form action={action} className="grid gap-8 lg:grid-cols-[1fr_380px]">
      <input type="hidden" name="category" value={slug} />
      <input type="hidden" name="kind" value={cat?.kind} />
      <input type="hidden" name="styleId" value={style} />
      <div className="space-y-6">
        <section>
          <h2 className="mb-3 font-semibold">1. What are you making?</h2>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Documents & printables</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">{docs.map((c) => <CatButton key={c.slug} c={c} />)}</div>
          <p className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wider text-muted">Spreadsheets (Excel + Google Sheets)</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">{sheets.map((c) => <CatButton key={c.slug} c={c} />)}</div>
          <p className="mt-3 text-sm text-muted">{cat?.description}</p>
        </section>

        <section className="card space-y-4 p-5">
          <h2 className="font-semibold">2. Describe it</h2>
          <div>
            <label className="label" htmlFor="topic">Title or topic</label>
            <input id="topic" name="topic" className="input" required minLength={3} maxLength={160} placeholder={cat?.kind === "spreadsheet" ? "e.g. Family Budget Planner 2027" : "e.g. 30-Day Self-Care Planner for New Moms"} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="niche">Niche</label>
              <input id="niche" name="niche" className="input" list="niches" placeholder="Personal finance" />
              <datalist id="niches">{NICHES.map((n) => <option key={n} value={n} />)}</datalist>
            </div>
            <div>
              <label className="label" htmlFor="audience">Audience</label>
              <input id="audience" name="audience" className="input" list="audiences" placeholder="Busy professionals" />
              <datalist id="audiences">{AUDIENCES.map((n) => <option key={n} value={n} />)}</datalist>
            </div>
          </div>
          {cat?.kind === "document" ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="label" htmlFor="pages">Pages ({pages})</label>
                <input id="pages" name="pages" type="range" min={1} max={maxPages} value={pages} onChange={(e) => setPages(Number(e.target.value))} className="w-full accent-[#5b4bdb]" />
                <p className="text-[11px] text-muted">Your plan allows up to {maxPages}.</p>
              </div>
              <div>
                <label className="label" htmlFor="tone">Tone</label>
                <select id="tone" name="tone" className="input">{["Warm & encouraging", "Professional", "Playful", "Minimal & direct", "Luxurious", "Faith-based"].map((t) => <option key={t}>{t}</option>)}</select>
              </div>
              <div>
                <label className="label" htmlFor="pageSize">Paper size</label>
                <select id="pageSize" name="pageSize" className="input"><option value="letter">US Letter</option><option value="a4">A4</option></select>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-3">
              <input type="hidden" name="pages" value={1} />
              <div>
                <label className="label" htmlFor="currency">Currency</label>
                <select id="currency" name="currency" className="input">{["USD", "EUR", "GBP", "CAD", "AUD", "BAM", "CHF", "INR", "JPY"].map((c) => <option key={c}>{c}</option>)}</select>
              </div>
            </div>
          )}
          <div>
            <label className="label" htmlFor="instructions">Anything else? <span className="font-normal text-muted">(optional)</span></label>
            <textarea id="instructions" name="instructions" className="input min-h-20" maxLength={1000} placeholder="e.g. Include a section on meal prep, use British spelling, add space for doodles…" />
          </div>
        </section>

        <section>
          <h2 className="mb-3 font-semibold">3. Pick a style</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {STYLE_PRESETS.map((s) => (
              <button type="button" key={s.id} onClick={() => setStyle(s.id)} className={`overflow-hidden rounded-xl border text-left transition ${style === s.id ? "border-brand ring-2 ring-brand/25" : "border-line hover:border-[#cfc9be]"}`}>
                <div className="flex h-16 items-end gap-1 p-2" style={{ background: s.theme.palette.background }}>
                  <span className="text-lg leading-none" style={{ fontFamily: `'${s.theme.headingFont}', serif`, color: s.theme.palette.primary }}>Aa</span>
                  <span className="ml-auto size-3 rounded-full" style={{ background: s.theme.palette.primary }} />
                  <span className="size-3 rounded-full" style={{ background: s.theme.palette.accent }} />
                  <span className="size-3 rounded-full" style={{ background: s.theme.palette.surface }} />
                </div>
                <p className="bg-white px-2 py-1.5 text-xs font-semibold">{s.name}</p>
              </button>
            ))}
          </div>
        </section>
      </div>

      <aside className="lg:sticky lg:top-6 lg:self-start">
        <div className="card space-y-4 p-5">
          <p className="text-sm text-muted">You&apos;re creating</p>
          <p className="display text-2xl font-semibold">{cat?.name}</p>
          <div className="flex justify-between rounded-lg bg-[#f6f3ee] px-3 py-2 text-sm"><span>Cost</span><b>{cost} credit{cost > 1 ? "s" : ""}</b></div>
          <div className="flex justify-between rounded-lg bg-[#f6f3ee] px-3 py-2 text-sm"><span>Credits left</span><b>{creditsLeft}</b></div>
          {state.error && <p className="rounded-lg bg-coral-50 px-3 py-2 text-sm text-[#b4462b]" role="alert">{state.error}</p>}
          <button className="btn btn-primary w-full py-3" disabled={pending || creditsLeft < cost}><Sparkles size={16} /> {pending ? "Starting…" : "Generate"}</button>
          {creditsLeft < cost && <Link href="/pricing" className="btn btn-outline w-full">Get more credits</Link>}
          <p className="text-xs text-muted">Generation runs in the background — you can leave this page. Failed generations never use credits.</p>
        </div>
      </aside>
    </form>
  );
}
