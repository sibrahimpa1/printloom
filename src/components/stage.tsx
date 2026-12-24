"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { DocSpec } from "@/lib/doc/types";
import { Mockup, SCENES, sceneFor, type Scene } from "./mockup";
import { DocThumb } from "./thumbs";

export interface Staged { id: string; title: string; meta: string; category: string; problems: number; doc?: DocSpec; /** A spreadsheet, already drawn: its formulas need not travel to the browser. */ sheet?: { large: React.ReactNode; small: React.ReactNode } }

const CHOICES: Scene[] = ["bound", "board", "frame", "fan"];

/** The latest products as printed objects, one at a time. */
export function Stage({ items }: { items: Staged[] }) {
  const [id, setId] = useState(items[0].id);
  const [scene, setScene] = useState<Scene | null>(null);
  const item = items.find((i) => i.id === id) ?? items[0];
  const own = sceneFor(item.category), shown = scene ?? own;
  return (
    <section aria-label="Latest products" className="hero relative grid gap-x-6 overflow-hidden p-5 md:min-h-[440px] md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:p-8">
      <div className="z-10 flex min-w-0 flex-col items-start">
        <span className="badge badge-glass">{item.problems ? `${item.problems} to check` : "Nothing to check"}</span>
        <h2 className="mt-4 text-[28px] font-semibold leading-[1.15] tracking-tight md:text-[34px]">{item.title}</h2>
        <p className="mt-2">{item.meta}</p>
        <Link href={`/app/projects/${item.id}${item.problems ? "?mode=check" : ""}`} className="btn btn-light mt-5">{item.problems ? "Check it" : "Open"}<ArrowRight size={16} aria-hidden /></Link>
        <div role="group" aria-label="On the stage" className="mt-6 flex gap-2 md:mt-auto">
          {items.map((i) => (
            <button key={i.id} type="button" aria-pressed={i.id === item.id} aria-label={i.title} title={i.title} onClick={() => { setId(i.id); setScene(null); }} className="grid size-12 place-items-center overflow-hidden rounded-[14px] bg-[rgb(60_10_90/.24)] transition-colors hover:bg-[rgb(60_10_90/.42)] aria-pressed:bg-white/30 aria-pressed:ring-2 aria-pressed:ring-white">
              {i.doc ? <DocThumb spec={i.doc} width={28} /> : i.sheet?.small}
            </button>
          ))}
        </div>
      </div>
      <div className="relative order-first grid h-[270px] place-items-center md:order-none md:h-auto">
        <div aria-hidden className="absolute left-1/2 top-1/2 size-[440px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(255_255_255/.34),transparent)]" />
        <div key={item.id + shown} className="relative max-md:[zoom:.76] md:max-xl:[zoom:.82]">{item.doc ? <Mockup spec={item.doc} scene={shown} width={shown === "fan" ? 200 : 222} /> : item.sheet?.large}</div>
      </div>
      {item.doc && (
        <div role="group" aria-label="Show as" className="absolute right-4 top-4 z-10 hidden gap-1 rounded-full bg-[rgb(60_10_90/.24)] p-1 sm:flex">
          {[...new Set([own, ...CHOICES])].map((s) => <button key={s} type="button" aria-pressed={s === shown} onClick={() => setScene(s)} className="min-h-8 rounded-full px-3 text-[13px] font-medium transition-colors hover:bg-white/15 aria-pressed:bg-white aria-pressed:text-brand-600">{SCENES[s]}</button>)}
        </div>
      )}
    </section>
  );
}
