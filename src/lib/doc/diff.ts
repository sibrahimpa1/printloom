import type { Block, DocSpec, Page } from "./types";
import { BLOCK_LABELS } from "./types";
import { textsOf } from "./text";

export type Change = "added" | "removed" | "changed" | "moved";
export interface BlockDiff { id: string; change: Change; label: string; before?: Block; after?: Block; words?: Word[] }
export interface PageDiff { id: string; change: Change | "same"; before: number | null; after: number | null; blocks: BlockDiff[] }
export interface DocDiff { pages: PageDiff[]; design: string[]; count: number }
export interface Word { text: string; op: "same" | "add" | "del" }

/** Key order must not matter: Postgres jsonb does not keep it. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
  return [...keys].every((k) => same(x[k], y[k]));
}

/** Longest common subsequence, as index pairs. */
function lcs<T>(a: T[], b: T[], eq: (x: T, y: T) => boolean = (x, y) => x === y): [number, number][] {
  const w = b.length + 1;
  const t = new Uint32Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) t[i * w + j] = eq(a[i], b[j]) ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  const out: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (eq(a[i], b[j])) out.push([i++, j++]);
    else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++;
    else j++;
  }
  return out;
}

export function diffWords(before: string, after: string): Word[] {
  const split = (s: string) => s.match(/\s+|[^\s]+/g) ?? [];
  const a = split(before), b = split(after);
  if (a.length * b.length > 4_000_000) return [{ text: before, op: "del" }, { text: after, op: "add" }];
  const out: Word[] = [];
  const push = (text: string, op: Word["op"]) => { const last = out.at(-1); if (last?.op === op) last.text += text; else if (text) out.push({ text, op }); };
  let i = 0, j = 0;
  for (const [x, y] of [...lcs(a, b), [a.length, b.length] as [number, number]]) {
    push(a.slice(i, x).join(""), "del");
    push(b.slice(j, y).join(""), "add");
    if (x < a.length) push(a[x], "same");
    i = x + 1;
    j = y + 1;
  }
  return readableDiff(out, before, after);
}

/** Struck and new words that alternate one by one can't be read: gather each run, and show a rewrite as old text, then new. */
function readableDiff(words: Word[], before: string, after: string): Word[] {
  const kept = words.filter((w) => w.op === "same").reduce((n, w) => n + w.text.trim().length, 0);
  if (before.trim() && after.trim() && kept < 0.4 * Math.max(before.length, after.length)) return [{ text: before, op: "del" }, { text: after, op: "add" }];
  const out: Word[] = [];
  let del = "", add = "";
  const flush = () => {
    if (del.trim()) out.push({ text: del, op: "del" });
    else if (del && !add.trim()) out.push({ text: del, op: "same" });
    if (add.trim()) out.push({ text: add, op: "add" });
    del = add = "";
  };
  words.forEach((w, i) => {
    if (w.op === "del") del += w.text;
    else if (w.op === "add") add += w.text;
    else if (!w.text.trim() && (del || add) && words[i + 1]) { del += w.text; add += w.text; }
    else { flush(); out.push(w); }
  });
  flush();
  return out;
}

/** Ids that kept their relative order; anything else with the same id was moved. */
const settled = (a: { id: string }[], b: { id: string }[]) => new Set(lcs(a.map((x) => x.id), b.map((x) => x.id)).map(([i]) => a[i].id));

function diffBlocks(a: Block[], b: Block[]): BlockDiff[] {
  const before = new Map(a.map((x) => [x.id, x])), after = new Map(b.map((x) => [x.id, x]));
  const still = settled(a.filter((x) => after.has(x.id)), b.filter((x) => before.has(x.id)));
  const out: BlockDiff[] = [];
  for (const x of a) if (!after.has(x.id)) out.push({ id: x.id, change: "removed", label: BLOCK_LABELS[x.type], before: x });
  for (const y of b) {
    const x = before.get(y.id);
    const label = BLOCK_LABELS[y.type];
    if (!x) out.push({ id: y.id, change: "added", label, after: y });
    else if (!same(x, y)) out.push({ id: y.id, change: "changed", label, before: x, after: y, words: diffWords(textsOf(x).join("\n"), textsOf(y).join("\n")) });
    else if (!still.has(y.id)) out.push({ id: y.id, change: "moved", label, before: x, after: y });
  }
  return out;
}

export function diffDocuments(a: DocSpec, b: DocSpec): DocDiff {
  const before = new Map(a.pages.map((p, i) => [p.id, i])), after = new Map(b.pages.map((p, i) => [p.id, i]));
  const still = settled(a.pages.filter((p) => after.has(p.id)), b.pages.filter((p) => before.has(p.id)));
  const pages: PageDiff[] = [];
  a.pages.forEach((p, i) => { if (!after.has(p.id)) pages.push({ id: p.id, change: "removed", before: i, after: null, blocks: [] }); });
  b.pages.forEach((p, i) => {
    const was = before.get(p.id);
    if (was === undefined) return void pages.push({ id: p.id, change: "added", before: null, after: i, blocks: [] });
    const blocks = diffBlocks(a.pages[was].blocks, p.blocks);
    const settings = !same({ ...a.pages[was], blocks: 0 }, { ...p, blocks: 0 });
    pages.push({ id: p.id, change: blocks.length || settings ? "changed" : still.has(p.id) ? "same" : "moved", before: was, after: i, blocks });
  });
  pages.sort((x, y) => (x.after ?? x.before ?? 0) - (y.after ?? y.before ?? 0));
  const design = designChanges(a, b);
  return { pages, design, count: design.length + pages.reduce((n, p) => n + (p.change === "same" ? 0 : Math.max(1, p.blocks.length)), 0) };
}

function designChanges(a: DocSpec, b: DocSpec): string[] {
  const out: string[] = [];
  if (a.title !== b.title) out.push(`Title: ${a.title} → ${b.title}`);
  for (const k of ["primary", "secondary", "accent", "background", "surface", "text", "muted"] as const) if (a.theme.palette[k] !== b.theme.palette[k]) out.push(`${k[0].toUpperCase()}${k.slice(1)} colour: ${a.theme.palette[k]} → ${b.theme.palette[k]}`);
  const names = { headingFont: "Heading font", bodyFont: "Body font", baseSize: "Text size", radius: "Corners", pageSize: "Paper", margins: "Margins", ornament: "Decoration" } as const;
  for (const [k, label] of Object.entries(names) as [keyof typeof names, string][]) if (a.theme[k] !== b.theme[k]) out.push(`${label}: ${a.theme[k]} → ${b.theme[k]}`);
  if (!same(a.print, b.print)) out.push("Print settings");
  if (!same(a.variables ?? [], b.variables ?? [])) out.push("Variables");
  return out;
}

/** Put one block or page back the way it was, leaving everything else as it is now. */
export function bringBack(current: DocSpec, old: DocSpec, target: { pageId: string; blockId?: string }): DocSpec {
  const oldIndex = old.pages.findIndex((p) => p.id === target.pageId);
  const oldPage = old.pages[oldIndex];
  if (!oldPage) return target.blockId || current.pages.length < 2 ? current : { ...current, pages: current.pages.filter((p) => p.id !== target.pageId) };
  const here = current.pages.find((p) => p.id === target.pageId);
  if (!here || !target.blockId) {
    if (here) return { ...current, pages: current.pages.map((p) => (p.id === oldPage.id ? oldPage : p)) };
    return { ...current, pages: insertAfter(current.pages, oldPage, old.pages.slice(0, oldIndex)) };
  }
  const at = oldPage.blocks.findIndex((b) => b.id === target.blockId);
  const block = oldPage.blocks[at];
  const rest = here.blocks.filter((b) => b.id !== target.blockId);
  const inPlace = here.blocks.some((b) => b.id === target.blockId) && block && !same(here.blocks.find((b) => b.id === target.blockId), block);
  const blocks = !block ? rest : inPlace ? here.blocks.map((b) => (b.id === block.id ? block : b)) : insertAfter(rest, block, oldPage.blocks.slice(0, at));
  return { ...current, pages: current.pages.map((p) => (p.id === here.id ? { ...p, blocks } : p)) };
}

/** Insert after the nearest earlier neighbour that still exists. */
function insertAfter<T extends { id: string }>(list: T[], item: T, earlier: T[]): T[] {
  for (let i = earlier.length - 1; i >= 0; i--) {
    const at = list.findIndex((x) => x.id === earlier[i].id);
    if (at >= 0) return [...list.slice(0, at + 1), item, ...list.slice(at + 1)];
  }
  return [item, ...list];
}

export interface Merge<S> { spec: S; conflicts: string[] }

/**
 * Three-way merge for two tabs editing one product. Changes to different blocks both
 * survive; where both sides changed the same thing, `mine` wins and is listed.
 */
export function mergeDocuments(base: DocSpec, mine: DocSpec, theirs: DocSpec): Merge<DocSpec> {
  const conflicts: string[] = [];
  const pick = <T,>(b: T, m: T, t: T, label: string): T => {
    if (same(m, b)) return t;
    if (!same(t, b) && !same(m, t)) conflicts.push(label);
    return m;
  };
  const mergeList = <T extends { id: string }>(b: T[], m: T[], t: T[], join: (b: T | undefined, m: T, t: T) => T, label: (x: T) => string): T[] => {
    const B = new Map(b.map((x) => [x.id, x])), T_ = new Map(t.map((x) => [x.id, x])), M = new Map(m.map((x) => [x.id, x]));
    // Follow whichever side reordered; mine if both did.
    const order = same(m.filter((x) => B.has(x.id)).map((x) => x.id), b.filter((x) => M.has(x.id)).map((x) => x.id)) ? t : m;
    const other = order === t ? m : t;
    let out: T[] = [];
    for (const x of order) {
      const mm = M.get(x.id), tt = T_.get(x.id), bb = B.get(x.id);
      if (mm && tt) out.push(join(bb, mm, tt));
      else if (!bb) out.push(x); // added on one side
      else if (!same(x, bb)) { conflicts.push(label(x)); out.push(x); } // edited here, deleted there: keep the edit
    }
    other.forEach((x, i) => {
      if (out.some((o) => o.id === x.id)) return;
      const bb = B.get(x.id);
      if (bb && same(x, bb)) return; // deleted on the other side, untouched here
      if (bb) conflicts.push(label(x));
      out = insertAfter(out, x, other.slice(0, i));
    });
    return out;
  };
  const blockLabel = (b: Block) => BLOCK_LABELS[b.type];
  const merged = mergeList<Page>(base.pages, mine.pages, theirs.pages, (b, m, t) => ({
    ...(pick({ ...b, blocks: [] } as unknown as Page, { ...m, blocks: [] }, { ...t, blocks: [] }, "Page layout")),
    blocks: mergeList(b?.blocks ?? [], m.blocks, t.blocks, (bb, mm, tt) => (bb ? pick(bb, mm, tt, blockLabel(mm)) : mm), blockLabel),
  }), () => "Page");
  // Each tab may have deleted the pages the other one kept.
  if (!merged.length) conflicts.push("Page");
  const pages = merged.length ? merged : mine.pages;
  const theme = Object.fromEntries(Object.keys(mine.theme).map((k) => [k, pick(base.theme[k as "styleId"], mine.theme[k as "styleId"], theirs.theme[k as "styleId"], "Design")])) as unknown as DocSpec["theme"];
  return {
    spec: { ...mine, title: pick(base.title, mine.title, theirs.title, "Title"), theme, print: pick(base.print, mine.print, theirs.print, "Print settings"), variables: pick(base.variables, mine.variables, theirs.variables, "Variables"), pages },
    conflicts: [...new Set(conflicts)],
  };
}
