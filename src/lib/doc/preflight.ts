import type { Block, DocSpec, Page, PrintSettings } from "./types";
import { BLOCK_LABELS, DEFAULT_PRINT, blankBlock, newId } from "./types";
import { contrast, readable } from "./color";
import { neededScale, overflowing, type PageBox } from "./measure";
import { mapText, textsOf, tokensIn, withSamples } from "./text";

/**
 * Print checks. Rules read the document and the browser's own layout; every fix is a
 * pure function from one document to another, so "Fix all" is a single undo step.
 */
export type Rule = "overflow" | "bleed" | "resolution" | "contrast" | "small-type" | "placeholder" | "variable" | "missing-image" | "blank-page" | "old-calendar" | "edge";
export interface Issue {
  id: string;
  rule: Rule;
  severity: "error" | "warning";
  title: string;
  detail: string;
  pageId?: string;
  blockId?: string;
  /** What the fix will do, as a button label. Absent when only a person can decide. */
  fix?: string;
}
export type ImageSizes = Record<string, { width: number | null; height: number | null } | undefined>;
export interface CheckInput { spec: DocSpec; layout: PageBox[]; images?: ImageSizes; today?: Date }

const MIN_DPI = { shop: 300, home: 150, screen: 96 } as const;
const PLACEHOLDERS = new Set(
  (["heading", "paragraph", "list", "checklist", "quote", "callout", "tracker"] as const).flatMap((t) => textsOf(blankBlock(t))).filter((t) => t.length > 3 && !["Tip", "Habit tracker"].includes(t)),
);
const isPlaceholder = (s: string) => PLACEHOLDERS.has(s) || /lorem ipsum/i.test(s);

/** The block without its placeholder text, or nothing when that was all it said. */
function withoutPlaceholder(b: Block): Block[] {
  const mine = (items: string[]) => items.filter((x) => !isPlaceholder(x));
  switch (b.type) {
    case "heading": case "paragraph": case "quote": return isPlaceholder(b.text) ? [] : [mapText(b, blank)];
    case "list": case "checklist": { const items = mine(b.items); return items.length ? [{ ...b, items }] : []; }
    case "tracker": { const rows = mine(b.rows); return rows.length ? [mapText({ ...b, rows }, blank) as Block] : []; }
    case "callout": return isPlaceholder(b.text) && (!b.title || b.title === "Tip" || isPlaceholder(b.title)) ? [] : [mapText(b, blank)];
    default: return [mapText(b, blank)];
  }
}
const blank = (s: string) => (isPlaceholder(s) ? "" : s);

export function checkDocument({ spec, layout, images = {}, today = new Date() }: CheckInput): Issue[] {
  const print = spec.print ?? DEFAULT_PRINT;
  const issues: Issue[] = [];
  const known = new Set((spec.variables ?? []).filter((v) => v.sample.trim()).map((v) => v.name));
  const boxes = new Map(layout.map((p) => [p.id, p]));
  const untitled = tokensIn(spec.title).find((n) => !known.has(n));
  if (untitled) issues.push({ id: "variable:title", rule: "variable", severity: "error", title: `{{${untitled}}} has no value`, detail: "The title would be printed with the code in it." });

  spec.pages.forEach((page, i) => {
    const on = `Page ${i + 1}`;
    if (!page.blocks.length) {
      issues.push({ id: `blank-page:${page.id}`, rule: "blank-page", severity: "warning", pageId: page.id, title: `${on} is blank`, detail: "It will be printed as an empty sheet.", fix: spec.pages.length > 1 ? "Delete page" : undefined });
    }
    const box = boxes.get(page.id);
    const cut = box ? overflowing(box) : [];
    if (box && cut.length) {
      const scale = neededScale(box) * (page.fit ?? 1);
      const plan = planOverflow(page, box);
      issues.push({
        id: `overflow:${page.id}`, rule: "overflow", severity: "error", pageId: page.id, blockId: cut[0].id,
        title: `${on} runs off the paper`,
        detail: `${cut.length === 1 ? labelOf(page, cut[0].id) : `${cut.length} blocks`} would be cut off.`,
        fix: plan.kind === "shrink" ? `Shrink to ${Math.floor(scale * 98)}%` : plan.kind === "none" ? undefined : "Continue on a new page",
      });
    }
    for (const b of page.blocks) {
      const at = { pageId: page.id, blockId: b.id };
      if (b.type === "image") {
        if (!b.assetId) {
          issues.push({ id: `missing-image:${b.id}`, rule: "missing-image", severity: "error", ...at, title: `Empty image on page ${i + 1}`, detail: "A grey box would be printed.", fix: "Remove it" });
        } else {
          const r = resolution(b, box, images[b.assetId], page.fit);
          const need = MIN_DPI[print.target];
          if (r && r.dpi < need) {
            const width = Math.floor(((b.widthPct ?? 100) * r.dpi) / need);
            issues.push({ id: `resolution:${b.id}`, rule: "resolution", severity: r.dpi < need / 2 ? "error" : "warning", ...at, title: `Image on page ${i + 1} is ${Math.round(r.dpi)} dpi`, detail: `${print.target === "shop" ? "A print shop" : print.target === "home" ? "A home printer" : "A screen"} needs ${need}.`, fix: width >= 20 && b.height * (r.dpi / need) >= 40 ? `Shrink to ${width}% wide` : undefined });
          }
        }
      }
      const missing = [...new Set(textsOf(b).flatMap(tokensIn))].filter((n) => !known.has(n));
      if (missing.length) issues.push({ id: `variable:${b.id}`, rule: "variable", severity: "error", ...at, title: `{{${missing[0]}}} has no value`, detail: `The code itself would be printed on page ${i + 1}.` });
      if (textsOf(b).some(isPlaceholder)) issues.push({ id: `placeholder:${b.id}`, rule: "placeholder", severity: "warning", ...at, title: `Placeholder text on page ${i + 1}`, detail: `“${textsOf(b).find(isPlaceholder)}”`, fix: "Remove it" });
    }
    const size = (spec.theme.baseSize * 0.9 * (page.fit ?? 1));
    if (page.fit && size < 7 && print.target !== "screen") issues.push({ id: `small-type:${page.id}`, rule: "small-type", severity: "warning", pageId: page.id, title: `Type on page ${i + 1} is ${size.toFixed(1)} pt`, detail: "Under 7 pt is hard to read on paper." });
  });

  for (const pair of contrastPairs(spec)) {
    const ratio = contrast(spec.theme.palette[pair.color], pair.on);
    if (ratio < pair.min) issues.push({ id: `contrast:${pair.id}`, rule: "contrast", severity: ratio < pair.min / 1.8 ? "error" : "warning", title: `Faint ${pair.what}`, detail: `Contrast ${ratio.toFixed(1)}, needs ${pair.min}.`, fix: "Adjust colour" });
  }

  const shift = calendarShift(spec, today);
  if (shift) {
    const first = calendars(spec)[0];
    issues.push({ id: "old-calendar", rule: "old-calendar", severity: "warning", pageId: spec.pages.find((p) => p.blocks.includes(first))?.id, blockId: first.id, title: `Calendar starts in ${monthName(first)}`, detail: "Every month in it has passed.", fix: `Start in ${monthName(addMonths(first, shift))}` });
  }

  const colourToEdge = spec.theme.ornament === "band" || spec.theme.ornament === "corner" || spec.theme.ornament === "dots" || contrast(spec.theme.palette.background, "#ffffff") > 1.15;
  if (print.target === "shop" && !print.bleed && colourToEdge) issues.push({ id: "bleed", rule: "bleed", severity: "error", title: "No bleed", detail: "Colour reaches the edge, so trimming can leave a white line.", fix: "Add bleed" });
  if (print.target === "home" && spec.theme.ornament === "band") issues.push({ id: "edge", rule: "edge", severity: "warning", title: "Colour runs to the edge", detail: "Home printers leave a white border.", fix: "Use a frame" });
  return issues.sort((a, b) => Number(b.severity === "error") - Number(a.severity === "error"));
}

/** Rules that need no layout, for a quick count on the product list. */
export const checkWithoutLayout = (spec: DocSpec, images?: ImageSizes, today?: Date) => checkDocument({ spec, layout: [], images, today });

export function applyFix({ spec, layout, images = {}, today = new Date() }: CheckInput, issue: Issue): DocSpec {
  if (!issue.fix) return spec;
  const print = spec.print ?? DEFAULT_PRINT;
  const onPage = (fn: (p: Page) => Page) => ({ ...spec, pages: spec.pages.map((p) => (p.id === issue.pageId ? fn(p) : p)) });
  const dropBlock = () => onPage((p) => ({ ...p, blocks: p.blocks.filter((b) => b.id !== issue.blockId) }));
  switch (issue.rule) {
    case "overflow": {
      const at = spec.pages.findIndex((p) => p.id === issue.pageId);
      const box = layout.find((p) => p.id === issue.pageId);
      if (at < 0 || !box) return spec;
      return { ...spec, pages: [...spec.pages.slice(0, at), ...fixOverflow(spec.pages[at], box), ...spec.pages.slice(at + 1)] };
    }
    case "resolution":
      return onPage((p) => ({
        ...p,
        blocks: p.blocks.map((b) => {
          if (b.id !== issue.blockId || b.type !== "image" || !b.assetId) return b;
          const r = resolution(b, layout.find((x) => x.id === p.id), images[b.assetId], p.fit);
          if (!r) return b;
          const k = Math.min(1, r.dpi / MIN_DPI[print.target]);
          return { ...b, widthPct: Math.max(20, Math.floor((b.widthPct ?? 100) * k)), height: Math.max(40, Math.floor(b.height * k)) };
        }),
      }));
    case "contrast": {
      const pairs = contrastPairs(spec);
      const color = pairs.find((p) => `contrast:${p.id}` === issue.id)?.color;
      if (!color) return spec;
      // One ink can sit on several papers; satisfy them all at once.
      const next = pairs.filter((p) => p.color === color).reduce((c, p) => readable(c, p.on, p.min), spec.theme.palette[color]);
      return { ...spec, theme: { ...spec.theme, palette: { ...spec.theme.palette, [color]: next } } };
    }
    case "placeholder": return onPage((p) => ({ ...p, blocks: p.blocks.flatMap((b) => (b.id === issue.blockId ? withoutPlaceholder(b) : [b])) }));
    case "missing-image": return dropBlock();
    case "blank-page": return spec.pages.length > 1 ? { ...spec, pages: spec.pages.filter((p) => p.id !== issue.pageId) } : spec;
    case "old-calendar": {
      const shift = calendarShift(spec, today);
      return { ...spec, pages: spec.pages.map((p) => ({ ...p, blocks: p.blocks.map((b) => (b.type === "calendar" ? { ...b, ...addMonths(b, shift) } : b)) })) };
    }
    case "bleed": return { ...spec, print: { ...print, bleed: true } };
    case "edge": return { ...spec, theme: { ...spec.theme, ornament: "frame" } };
    default: return spec;
  }
}

/** Fix everything that can be fixed. Moving a block changes the layout, so it measures again after each one. */
export async function fixAll(spec: DocSpec, measure: (s: DocSpec) => PageBox[] | Promise<PageBox[]>, opts: { images?: ImageSizes; today?: Date } = {}): Promise<{ spec: DocSpec; fixed: number; left: Issue[] }> {
  let current = spec, fixed = 0;
  const tried = new Map<string, number>();
  for (let round = 0; round < 400; round++) {
    const input = { ...opts, spec: current, layout: await measure(withSamples(current)) };
    const issues = checkDocument(input);
    const next = issues.find((i) => i.fix && (tried.get(i.id) ?? 0) < 2);
    if (!next) return { spec: current, fixed, left: issues };
    tried.set(next.id, (tried.get(next.id) ?? 0) + 1);
    const after = applyFix(input, next);
    if (after !== current) fixed++;
    current = after;
  }
  return { spec: current, fixed, left: checkDocument({ ...opts, spec: current, layout: await measure(withSamples(current)) }) };
}

// ── overflow ─────────────────────────────────────────────────────────
type Plan = { kind: "shrink" } | { kind: "move"; from: number } | { kind: "split"; index: number; keep: number } | { kind: "none" };

function planOverflow(page: Page, box: PageBox): Plan {
  const scale = neededScale(box) * (page.fit ?? 1);
  // A little too long: a slightly smaller page reads better than one orphaned line on the next.
  const single = page.layout === "cover" || page.layout === "centered" || page.layout === "two-column";
  if (scale >= 0.9 || (single && scale >= 0.62)) return { kind: "shrink" };
  if (single) return { kind: "none" };
  const cut = overflowing(box);
  const index = page.blocks.findIndex((b) => b.id === cut[0]?.id);
  if (index < 0) return { kind: "none" };
  const b = page.blocks[index];
  const at = box.blocks.find((x) => x.id === b.id)!;
  const room = (box.content.bottom - at.top) / (at.bottom - at.top);
  const rows = rowsOf(b);
  const keep = Math.floor(rows * room - 1);
  if (rows > 3 && keep >= 2) return { kind: "split", index, keep: Math.min(keep, rows - 1) };
  // Never leave a heading alone at the foot of the page.
  let from = index;
  while (from > 0 && page.blocks[from - 1].type === "heading") from--;
  if (from > 0) return { kind: "move", from };
  return scale >= 0.62 ? { kind: "shrink" } : { kind: "none" };
}

function rowsOf(b: Block): number {
  switch (b.type) {
    case "table": case "tracker": return b.rows.length;
    case "list": case "checklist": return b.items.length;
    case "lines": return b.count;
    default: return 0;
  }
}

function splitBlock(b: Block, keep: number): [Block, Block] {
  const id = newId();
  switch (b.type) {
    case "table": return [{ ...b, rows: b.rows.slice(0, keep) }, { ...b, id, rows: b.rows.slice(keep) }];
    case "tracker": return [{ ...b, rows: b.rows.slice(0, keep) }, { ...b, id, rows: b.rows.slice(keep) }];
    case "list": case "checklist": return [{ ...b, items: b.items.slice(0, keep) }, { ...b, id, items: b.items.slice(keep) }];
    case "lines": return [{ ...b, count: keep }, { ...b, id, count: b.count - keep }];
    default: throw new Error(`${b.type} can't be split`);
  }
}

function fixOverflow(page: Page, box: PageBox): Page[] {
  const plan = planOverflow(page, box);
  const nextPage = (blocks: Block[]): Page => ({ id: newId("p"), layout: page.layout, ...(page.fit ? { fit: page.fit } : {}), blocks });
  switch (plan.kind) {
    case "shrink": return [{ ...page, fit: Math.max(0.6, Math.floor(neededScale(box) * (page.fit ?? 1) * 98) / 100) }];
    case "move": return [{ ...page, blocks: page.blocks.slice(0, plan.from) }, nextPage(page.blocks.slice(plan.from))];
    case "split": {
      const [a, b] = splitBlock(page.blocks[plan.index], plan.keep);
      return [{ ...page, blocks: [...page.blocks.slice(0, plan.index), a] }, nextPage([b, ...page.blocks.slice(plan.index + 1)])];
    }
    case "none": return [page];
  }
}

// ── images, colour, calendars ────────────────────────────────────────
function resolution(b: Extract<Block, { type: "image" }>, box: PageBox | undefined, size: ImageSizes[string], fit = 1): { dpi: number } | null {
  const at = box?.blocks.find((x) => x.id === b.id);
  if (!at || !size?.width || !size.height) return null; // vector art has no resolution
  const w = (at.right - at.left) * ((b.widthPct ?? 100) / 100), h = (b.height * fit) / 96;
  // object-fit: cover enlarges the image until both sides are filled.
  return { dpi: Math.min(size.width / w, size.height / h) };
}

function contrastPairs(spec: DocSpec) {
  const p = spec.theme.palette;
  const types = new Set(spec.pages.flatMap((x) => x.blocks.map((b) => b.type)));
  const has = (...t: Block["type"][]) => t.some((x) => types.has(x));
  const all: ({ id: string; what: string; color: keyof typeof p; on: string; min: number } | false)[] = [
    { id: "text", what: "body text", color: "text", on: p.background, min: 4.5 },
    has("callout", "quote", "table") && { id: "text-surface", what: "text in tinted boxes", color: "text", on: p.surface, min: 4.5 },
    has("heading", "table", "calendar") && { id: "primary", what: "headings", color: "primary", on: p.background, min: 3 },
    has("table") && { id: "table", what: "table headings", color: "primary", on: p.background, min: 4.5 },
    has("heading", "lines", "tracker") && { id: "secondary", what: "small headings", color: "secondary", on: p.background, min: 4.5 },
    spec.pages.some((x) => x.layout === "standard" || x.layout === "two-column") && { id: "muted", what: "page numbers", color: "muted", on: p.background, min: 4.5 },
  ];
  return all.filter((x) => x !== false);
}

const calendars = (spec: DocSpec) => spec.pages.flatMap((p) => p.blocks).filter((b) => b.type === "calendar");
const months = (c: { year: number; month: number }) => c.year * 12 + c.month - 1;
const addMonths = (c: { year: number; month: number }, n: number) => ({ year: Math.floor((months(c) + n) / 12), month: ((months(c) + n) % 12) + 1 });
const monthName = (c: { year: number; month: number }) => `${new Date(Date.UTC(2000, c.month - 1, 1)).toLocaleString("en-US", { month: "long", timeZone: "UTC" })} ${c.year}`;

/** Months to move every calendar so the set starts next month. 0 while any of it is still ahead. */
function calendarShift(spec: DocSpec, today: Date): number {
  const all = calendars(spec);
  if (!all.length) return 0;
  const now = today.getFullYear() * 12 + today.getMonth();
  if (Math.max(...all.map(months)) >= now) return 0;
  return now + 1 - Math.min(...all.map(months));
}

const labelOf = (page: Page, id: string) => { const b = page.blocks.find((x) => x.id === id); return b ? BLOCK_LABELS[b.type] : "A block"; };

export const printOf = (spec: DocSpec): PrintSettings => spec.print ?? DEFAULT_PRINT;
