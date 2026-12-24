"use client";

import { Fragment, useMemo } from "react";
import type { DocSpec } from "@/lib/doc/types";
import { bringBack, diffDocuments, type BlockDiff, type Change } from "@/lib/doc/diff";
import { PageThumb } from "./thumb";

const WORD: Record<Change, string> = { added: "added", removed: "removed", changed: "changed", moved: "moved" };
const outline = (blocks: BlockDiff[], side: "before" | "after") => {
  const ids = blocks.filter((b) => b[side]).map((b) => `[data-block="${b.id}"]`);
  return ids.length ? `${ids.join(",")} { outline: 5px solid #5a2ad1; outline-offset: 5px; }` : "";
};

/** An earlier version next to the current one: only what differs, block by block. */
export function Compare({ then, now, title, onChange }: { then: DocSpec; now: DocSpec; title: string; onChange: (s: DocSpec) => void }) {
  const diff = useMemo(() => diffDocuments(then, now), [then, now]);
  const pages = diff.pages.filter((p) => p.change !== "same");
  if (!diff.count) return <div className="dots h-full p-6"><p className="font-display text-xl">Same as now</p></div>;
  return (
    <div className="dots h-full overflow-y-auto p-4 md:p-6" data-testid="compare">
      <div className="mx-auto max-w-4xl space-y-8">
        {diff.design.length > 0 && (
          <section className="sheet p-4"><h2 className="subtitle">Design</h2><ul className="mt-1">{diff.design.map((d) => <li key={d} className="break-words">{d}</li>)}</ul></section>
        )}
        {pages.map((p) => (
          <section key={p.id} className="sheet p-4" aria-label={`Page ${(p.after ?? p.before ?? 0) + 1}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="subtitle">Page {(p.after ?? p.before ?? 0) + 1}{p.change !== "changed" && <span className="font-normal text-muted"> {WORD[p.change as Change]}</span>}</h2>
              {p.change !== "moved" && <button type="button" className="link" onClick={() => onChange(bringBack(now, then, { pageId: p.id }))}>{p.change === "added" ? "Remove page" : p.change === "removed" ? "Bring page back" : "Bring whole page back"}</button>}
            </div>
            <div className="mt-3 grid gap-6 lg:grid-cols-[auto_1fr]">
              <div className="flex gap-5">
                {([["before", then, p.before, title], ["after", now, p.after, "Now"]] as const).map(([side, spec, index, label]) => index !== null && (
                  <figure key={side}>
                    <PageThumb key={`${side}${index}`} spec={spec} page={index} width={140} highlight={outline(p.blocks, side)} />
                    <figcaption className="mt-2 w-[140px] truncate text-[13px] text-muted">{label}</figcaption>
                  </figure>
                ))}
              </div>
              <ul className="min-w-0">
                {p.blocks.map((b) => (
                  <li key={b.id} className="border-b border-line py-2 first:pt-0 last:border-0">
                    <div className="flex items-baseline justify-between gap-3"><span className="font-semibold">{b.label} <span className="font-normal text-muted">{WORD[b.change]}</span></span><button type="button" className="link shrink-0 text-[13px]" onClick={() => onChange(bringBack(now, then, { pageId: p.id, blockId: b.id }))}>{b.change === "added" ? "Remove" : "Bring back"}</button></div>
                    {b.words && b.words.some((w) => w.op !== "same") && (
                      <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-[13px]">{b.words.map((w, i) => (w.op === "same" ? <span key={i}>{w.text}</span> : w.op === "del" ? <Fragment key={i}><del className="text-muted">{w.text}</del>{b.words![i + 1]?.op === "add" && " "}</Fragment> : <ins key={i} className="bg-brand-100 no-underline">{w.text}</ins>))}</p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
