"use client";

import { useActionState, useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import { WandSparkles } from "lucide-react";
import { Laptop, Mockup, SCENES, sceneFor, type Scene } from "@/components/mockup";
import { SheetThumb } from "@/components/thumbs";
import { assembleDoc, sheetTheme } from "@/lib/ai/assemble";
import { demoDocument } from "@/lib/ai/demo";
import { creditsFor } from "@/lib/ai/pricing";
import type { GenerateParams } from "@/lib/ai/schemas";
import { AUDIENCES, NICHES, getCategory } from "@/lib/catalog";
import { STYLE_PRESETS } from "@/lib/doc/themes";
import { buildSheetSpec, getBlueprint } from "@/lib/sheet/blueprints";
import { generateAction } from "./actions";

interface Cat { slug: string; name: string; kind: "document" | "spreadsheet"; defaultPages: number }
const TONES = ["Warm & encouraging", "Professional", "Playful", "Minimal & direct", "Luxurious", "Faith-based"];
const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "BAM", "CHF", "INR", "JPY"];

/** Without `creditsLeft` there is no plan to charge: the product is made from the built-in sample text. */
export function GeneratorForm({ categories, maxPages, creditsLeft, initialCategory }: { categories: Cat[]; maxPages: number; creditsLeft?: number; initialCategory?: string }) {
  const [state, action, pending] = useActionState(generateAction, {});
  const first = categories.find((c) => c.slug === initialCategory) ?? categories[0];
  const [slug, setSlug] = useState(first?.slug);
  const cat = categories.find((c) => c.slug === slug)!;
  const [pages, setPages] = useState(Math.min(first?.defaultPages ?? 6, maxPages));
  const [style, setStyle] = useState("minimal");
  const [topic, setTopic] = useState("");
  const [pageSize, setPageSize] = useState<"letter" | "a4">("letter");
  const cost = creditsFor(cat.kind, pages);
  const short = creditsLeft !== undefined && creditsLeft < cost;
  const doc = cat.kind === "document";

  return (
    <form action={action} className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <input type="hidden" name="kind" value={cat.kind} />
      <div className="card space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="category">Product</label>
            <select id="category" name="category" className="input" value={slug} onChange={(e) => { const c = categories.find((x) => x.slug === e.target.value)!; setSlug(c.slug); setPages(Math.min(c.defaultPages, maxPages)); }}>
              {([["document", "Documents"], ["spreadsheet", "Spreadsheets"]] as const).map(([kind, label]) => <optgroup key={kind} label={label}>{categories.filter((c) => c.kind === kind).map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</optgroup>)}
            </select>
          </div>
          <div><label className="label" htmlFor="styleId">Style</label><select id="styleId" name="styleId" className="input" value={style} onChange={(e) => setStyle(e.target.value)}>{STYLE_PRESETS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        </div>
        <div><label className="label" htmlFor="topic">Title or topic</label><input id="topic" name="topic" className="input" required minLength={3} maxLength={160} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={doc ? "30-day self-care planner for new parents" : "Family budget 2027"} /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="niche">Subject</label><input id="niche" name="niche" className="input" list="niches" maxLength={80} /><datalist id="niches">{NICHES.map((n) => <option key={n} value={n} />)}</datalist></div>
          <div><label className="label" htmlFor="audience">Audience</label><input id="audience" name="audience" className="input" list="audiences" maxLength={80} /><datalist id="audiences">{AUDIENCES.map((n) => <option key={n} value={n} />)}</datalist></div>
          {doc ? (<>
            <div><label className="label" htmlFor="tone">Tone</label><select id="tone" name="tone" className="input">{TONES.map((t) => <option key={t}>{t}</option>)}</select></div>
            <div><label className="label" htmlFor="pageSize">Paper</label><select id="pageSize" name="pageSize" className="input" value={pageSize} onChange={(e) => setPageSize(e.target.value as "a4")}><option value="letter">US Letter</option><option value="a4">A4</option></select></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="pages">Pages</label><div className="flex items-center gap-3"><input id="pages" name="pages" type="range" min={1} max={maxPages} value={pages} onChange={(e) => setPages(Number(e.target.value))} className="range" /><span className="w-16 text-right tabular-nums">{pages} of {maxPages}</span></div></div>
          </>) : (<>
            <input type="hidden" name="pages" value={1} />
            <div><label className="label" htmlFor="currency">Currency</label><select id="currency" name="currency" className="input">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></div>
          </>)}
        </div>
        <div><label className="label" htmlFor="instructions">Notes</label><textarea id="instructions" name="instructions" className="input block" rows={3} maxLength={1000} /></div>
        {state.error && <p className="note note-alert" role="alert">{state.error}</p>}
        <div className="flex flex-wrap items-center gap-4">
          <button className="btn btn-primary" disabled={pending || short}><WandSparkles size={17} aria-hidden />{pending ? "Starting" : "Make it"}</button>
          {creditsLeft === undefined ? <span className="badge badge-brand">Sample text</span> : <span className="tabular-nums">{cost} of your {creditsLeft} {creditsLeft === 1 ? "credit" : "credits"}</span>}
          {short && <Link href="/pricing" className="link">Get more credits</Link>}
        </div>
      </div>
      <Preview slug={slug} style={style} topic={topic} pages={doc ? pages : 1} pageSize={pageSize} />
    </form>
  );
}

/** The layout this brief would get, on sample text. */
function Preview(now: { slug: string; style: string; topic: string; pages: number; pageSize: "letter" | "a4" }) {
  const slug = useDeferredValue(now.slug), style = useDeferredValue(now.style), topic = useDeferredValue(now.topic), pages = useDeferredValue(now.pages), pageSize = useDeferredValue(now.pageSize);
  const made = useMemo(() => {
    const cat = getCategory(slug);
    if (!cat) return null;
    const title = topic.trim() || cat.name;
    if (cat.blueprint) {
      const bp = getBlueprint(cat.blueprint);
      return { sheet: buildSheetSpec(bp.id, bp.demo({ niche: "", title, currency: "USD" }), { title, currency: "USD", category: slug, theme: sheetTheme(style) }) };
    }
    const params: GenerateParams = { kind: "document", category: slug, topic: title, niche: "", audience: "", styleId: style, pages, tone: "Warm", pageSize, currency: "USD", instructions: "" };
    return { doc: assembleDoc(demoDocument(params), params) };
  }, [slug, style, topic, pages, pageSize]);
  const [scene, setScene] = useState<Scene | null>(null);
  if (!made) return null;
  const own = sceneFor(slug), shown = scene ?? own;
  return (
    <figure className="hero relative hidden min-h-[560px] flex-col items-center justify-center gap-8 overflow-hidden p-8 lg:sticky lg:top-24 lg:flex">
      <div aria-hidden className="absolute left-1/2 top-1/2 size-[480px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(255_255_255/.34),transparent)]" />
      <div key={slug + shown} className="relative grid flex-1 place-items-center">{made.doc ? <Mockup spec={made.doc} scene={shown} width={shown === "fan" ? 210 : 264} /> : <Laptop><span className="block [zoom:1.9]"><SheetThumb spec={made.sheet!} width={196} /></span></Laptop>}</div>
      <figcaption className="relative flex w-full flex-wrap items-center justify-between gap-3">
        <span className="badge badge-glass">Layout with sample text</span>
        {made.doc && (
          <span role="group" aria-label="Show as" className="flex gap-1 rounded-full bg-[rgb(60_10_90/.24)] p-1">
            {[...new Set<Scene>([own, "fan"])].map((s) => <button key={s} type="button" aria-pressed={s === shown} onClick={() => setScene(s)} className="min-h-8 rounded-full px-3 text-[13px] font-medium transition-colors hover:bg-white/15 aria-pressed:bg-white aria-pressed:text-brand-600">{SCENES[s]}</button>)}
          </span>
        )}
      </figcaption>
    </figure>
  );
}
