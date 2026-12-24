import type { Block, DocSpec, Page, PrintSettings, Theme } from "./types";
import type { SheetPlan, Slot } from "./impose";
import { TICK_IN, ticks, withoutBleed } from "./impose";
import { fontFaceCss, fontStack } from "./fonts";
import { fontUrl } from "../urls";
import { contrast } from "./color";

/**
 * One renderer for every surface: the editor's live preview (iframe srcDoc),
 * the template thumbnails and the PDF export (headless Chrome prints this HTML).
 * Because preview and PDF share the exact same markup and CSS, what users see
 * while editing is what they download.
 */

export interface RenderOptions {
  mode: "preview" | "print" | "thumb";
  /** Resolve an image block to a URL (asset route in preview, data: URI in print). */
  resolveImage?: (block: Extract<Block, { type: "image" }>) => string | undefined;
  /** Only render these page indexes (thumbnails). */
  pages?: number[];
  /** Resolve a font file to a URL. Default: the app's own /fonts folder; the PDF passes data URIs. */
  fontSrc?: (file: string) => string;
}

export function esc(s: string | undefined | null): string {
  return (s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Light inline formatting: **bold**, *italic*, line breaks. */
function inline(s: string): string {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, "$1<em>$2</em>")
    .replace(/\n/g, "<br/>");
}

export const PAGE_SIZES = {
  letter: { w: 8.5, h: 11, css: "8.5in 11in" },
  a4: { w: 8.27, h: 11.69, css: "210mm 297mm" },
} as const;

/** Printers trim a little past the edge, so colour has to run on for 1/8 inch. */
export const BLEED_IN = 0.125;
/** Room around the bleed for crop marks. */
const MARKS_IN = 0.25;

/** Paper size of the PDF, and where the trimmed page sits on it, in inches. */
export function sheetGeometry(theme: Theme, print?: PrintSettings) {
  const trim = PAGE_SIZES[theme.pageSize];
  const bleed = print?.bleed ? BLEED_IN : 0;
  const offset = bleed && print?.marks ? bleed + MARKS_IN : bleed;
  return { trim, bleed, offset, w: trim.w + 2 * offset, h: trim.h + 2 * offset };
}

export const MARGINS = { narrow: 0.5, normal: 0.75, wide: 1 } as const;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function calendarMatrix(year: number, month: number, weekStart: "sun" | "mon" = "mon"): (number | null)[][] {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0 = Sunday
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const offset = weekStart === "mon" ? (first + 6) % 7 : first;
  const cells: (number | null)[] = Array(offset).fill(null);
  for (let d = 1; d <= days; d++) cells.push(d);
  while (cells.length % 7) cells.push(null);
  const weeks: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export function weekdayLabels(weekStart: "sun" | "mon" = "mon"): string[] {
  return weekStart === "mon" ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
}

function renderBlock(b: Block, opts: RenderOptions): string {
  const attrs = `data-block="${esc(b.id)}" class="blk blk-${b.type}"`;
  switch (b.type) {
    case "heading":
      return `<h${b.level} ${attrs}>${inline(b.text)}</h${b.level}>`;
    case "paragraph":
      return `<p ${attrs} style="text-align:${b.align ?? "left"}">${inline(b.text)}</p>`;
    case "list": {
      const tag = b.ordered ? "ol" : "ul";
      return `<${tag} ${attrs}>${b.items.map((i) => `<li>${inline(i)}</li>`).join("")}</${tag}>`;
    }
    case "checklist":
      return `<ul ${attrs}>${b.items.map((i) => `<li><span class="box"></span><span>${inline(i)}</span></li>`).join("")}</ul>`;
    case "quote":
      return `<figure ${attrs}><blockquote>${inline(b.text)}</blockquote>${b.attribution ? `<figcaption>— ${esc(b.attribution)}</figcaption>` : ""}</figure>`;
    case "callout":
      return `<aside ${attrs} data-tone="${b.tone}">${b.title ? `<div class="callout-title">${esc(b.title)}</div>` : ""}<div>${inline(b.text)}</div></aside>`;
    case "table": {
      const head = `<thead><tr>${b.columns.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead>`;
      const body = `<tbody>${b.rows.map((r) => `<tr>${b.columns.map((_, i) => `<td>${inline(r[i] ?? "")}</td>`).join("")}</tr>`).join("")}</tbody>`;
      return `<table ${attrs}>${head}${body}</table>`;
    }
    case "lines":
      return `<div ${attrs}>${b.label ? `<div class="lines-label">${esc(b.label)}</div>` : ""}${"<div class=\"line\"></div>".repeat(b.count)}</div>`;
    case "prompt":
      return `<div ${attrs}><div class="prompt-q">${inline(b.question)}</div>${"<div class=\"line\"></div>".repeat(b.lines)}</div>`;
    case "tracker": {
      const head = `<tr><th class="tr-label"></th>${b.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr>`;
      const rows = b.rows.map((r) => `<tr><td class="tr-label">${esc(r)}</td>${b.columns.map(() => `<td><span class="dot"></span></td>`).join("")}</tr>`).join("");
      return `<div ${attrs}>${b.title ? `<div class="tracker-title">${esc(b.title)}</div>` : ""}<table>${head}${rows}</table></div>`;
    }
    case "calendar": {
      const ws = b.weekStart ?? "mon";
      const weeks = calendarMatrix(b.year, b.month, ws);
      const head = `<tr>${weekdayLabels(ws).map((d) => `<th>${d}</th>`).join("")}</tr>`;
      const rows = weeks.map((w) => `<tr>${w.map((d) => `<td>${d ? `<span>${d}</span>` : ""}</td>`).join("")}</tr>`).join("");
      return `<div ${attrs}><div class="cal-head"><span class="cal-month">${MONTHS[b.month - 1]}</span><span class="cal-year">${b.year}</span></div>${b.note ? `<div class="cal-note">${inline(b.note)}</div>` : ""}<table class="cal-grid" style="--weeks:${weeks.length}">${head}${rows}</table></div>`;
    }
    case "image": {
      const src = opts.resolveImage?.(b);
      const width = b.widthPct && b.widthPct < 100 ? `;width:${b.widthPct}%;margin:0 auto` : "";
      const img = src
        ? `<img src="${esc(src)}" alt="${esc(b.caption)}" style="height:${b.height}px${width}"/>`
        : `<div class="img-placeholder" style="height:${b.height}px${width}">Image</div>`;
      return `<figure ${attrs}>${img}${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ""}</figure>`;
    }
    case "divider":
      return `<div ${attrs}><span></span><i></i><span></span></div>`;
    case "spacer":
      return `<div ${attrs} style="height:${b.size}px"></div>`;
  }
}

function renderPage(p: Page, i: number, total: number, spec: DocSpec, opts: RenderOptions): string {
  const blocks = p.blocks.map((b) => renderBlock(b, opts)).join("\n");
  const content = p.layout === "two-column" ? `<div class="cols">${blocks}</div>` : blocks;
  const footer = p.layout === "cover" || p.layout === "centered" ? "" : `<footer><span>${esc(spec.title)}</span><span>${i + 1}</span></footer>`;
  const fitted = p.fit && p.fit < 1 ? `<div class="fit" style="zoom:${p.fit}">${content}</div>` : content;
  const page = `<section class="page layout-${p.layout}" data-page="${esc(p.id)}" data-index="${i}" data-total="${total}"><div class="orn"></div><div class="content">${fitted}</div>${footer}</section>`;
  if (opts.mode !== "print") return page;
  const marks = spec.print?.bleed && spec.print.marks ? `<div class="marks">${"<i></i>".repeat(8)}</div>` : "";
  return `<div class="sheet">${page}${marks}</div>`;
}

/** Warnings are always on the same light orange, also on a dark design. */
const WARNING = "#FFF4E5";
const onWarning = (ink: string) => (contrast(ink, WARNING) >= 4.5 ? ink : "#4A2F0B");

/** Second line of defence behind the schema: nothing but a hex colour reaches the stylesheet. */
const safePalette = (p: Theme["palette"]) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, /^#[0-9a-fA-F]{6}$/.test(v) ? v : "#000000"])) as Theme["palette"];

export function docCss(input: Theme, mode: RenderOptions["mode"], fontSrc: (file: string) => string = fontUrl, printing?: PrintSettings): string {
  const theme = { ...input, palette: safePalette(input.palette) };
  const p = theme.palette;
  const size = PAGE_SIZES[theme.pageSize];
  const g = sheetGeometry(theme, printing);
  const m = MARGINS[theme.margins];
  const print = mode === "print";
  return `
${fontFaceCss([theme.headingFont, theme.bodyFont], fontSrc)}
@page { size: ${g.offset ? `${g.w}in ${g.h}in` : size.css}; margin: 0; }
:root { --b: ${g.bleed}in; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { background: ${print ? "#fff" : "transparent"}; font-family: ${fontStack(theme.bodyFont)}; color: ${p.text}; font-size: ${theme.baseSize}pt; line-height: 1.55; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.doc { display: flex; flex-direction: column; align-items: center; gap: ${print ? 0 : 28}px; padding: ${print ? 0 : 28}px 0; }
.page { position: relative; width: ${size.w}in; height: ${size.h}in; background: ${p.background}; ${g.bleed ? `box-shadow: 0 0 0 var(--b) ${p.background}; clip-path: inset(calc(-1 * var(--b)));` : "overflow: hidden;"} }
.sheet { position: relative; width: ${g.w}in; height: ${g.h}in; padding: ${g.offset}in; overflow: hidden; break-after: page; ${g.bleed ? "" : `background: ${p.background};`} }
.sheet:last-child { break-after: auto; }
${marksCss(g)}
.content { position: absolute; inset: ${m}in ${m}in ${m + 0.35}in ${m}in; display: flex; flex-direction: column; gap: 10pt; overflow: hidden; }
.content > * { flex-shrink: 0; }
.fit { display: flex; flex-direction: column; gap: 10pt; }
.cols { column-count: 2; column-gap: 0.35in; }
.cols > .blk { break-inside: avoid; margin-bottom: 10pt; }
footer { position: absolute; left: ${m}in; right: ${m}in; bottom: ${m * 0.55}in; display: flex; justify-content: space-between; font-size: 8pt; color: ${p.muted}; letter-spacing: .08em; text-transform: uppercase; border-top: 1px solid ${p.surface}; padding-top: 6pt; }
footer span { flex: none; white-space: nowrap; }
footer span:first-child { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; padding-right: 16pt; }
h1, h2, h3 { font-family: ${fontStack(theme.headingFont)}; color: ${p.primary}; margin: 0; line-height: 1.15; font-weight: 700; }
h1 { font-size: ${theme.baseSize * 2.6}pt; }
h2 { font-size: ${theme.baseSize * 1.7}pt; margin-top: 4pt; }
h3 { font-size: ${theme.baseSize * 1.25}pt; color: ${p.secondary}; }
p { margin: 0; }
ul, ol { margin: 0; padding-left: 1.3em; }
li { margin: 2pt 0; }
li::marker { color: ${p.accent}; font-weight: 700; }
.blk-checklist { list-style: none; padding-left: 0; }
.blk-checklist li { display: flex; gap: 8pt; align-items: flex-start; }
.box { flex: none; width: 11pt; height: 11pt; border: 1.5px solid ${p.secondary}; border-radius: ${Math.min(theme.radius, 4)}px; margin-top: 2.5pt; }
.blk-quote { margin: 4pt 0; padding: 10pt 16pt; border-left: 4px solid ${p.accent}; background: ${p.surface}; border-radius: 0 ${theme.radius}px ${theme.radius}px 0; }
.blk-quote blockquote { margin: 0; font-family: ${fontStack(theme.headingFont)}; font-size: ${theme.baseSize * 1.25}pt; color: ${p.primary}; font-style: italic; }
.blk-quote figcaption { margin-top: 4pt; color: ${p.secondary}; font-size: 9pt; }
.blk-callout { padding: 10pt 14pt; border-radius: ${theme.radius}px; background: ${p.surface}; border: 1px solid ${p.accent}55; }
.blk-callout[data-tone="warning"] { background: ${WARNING}; border-color: #F5A62355; color: ${onWarning(p.text)}; }
.blk-callout .callout-title { font-weight: 700; color: ${p.primary}; margin-bottom: 2pt; font-family: ${fontStack(theme.headingFont)}; }
.blk-callout[data-tone="warning"] .callout-title { color: ${onWarning(p.primary)}; }
table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: ${theme.baseSize * 0.9}pt; }
.blk-table { border: 1px solid ${p.surface}; border-radius: ${theme.radius}px; overflow: hidden; }
.blk-table th { background: ${p.primary}; color: ${p.background}; text-align: left; padding: 6pt 8pt; font-weight: 600; }
.blk-table td { padding: 6pt 8pt; border-top: 1px solid ${p.surface}; height: 20pt; }
.blk-table tbody tr:nth-child(even) td { background: ${p.surface}66; }
.line { border-bottom: 1px solid ${p.muted}88; height: 22pt; }
.lines-label, .prompt-q, .tracker-title { font-weight: 600; color: ${p.secondary}; }
.prompt-q { color: ${p.primary}; }
.blk-tracker table { table-layout: fixed; }
.blk-tracker th { font-size: 8pt; color: ${p.secondary}; padding: 3pt 0; text-align: center; font-weight: 600; }
.blk-tracker td { border-top: 1px solid ${p.surface}; text-align: center; padding: 4pt 0; }
.blk-tracker .tr-label { width: 30%; text-align: left; padding-right: 6pt; font-size: 9pt; }
.dot { display: inline-block; width: 10pt; height: 10pt; border-radius: 50%; border: 1.3px solid ${p.accent}; }
.cal-head { display: flex; align-items: baseline; justify-content: space-between; border-bottom: 2px solid ${p.primary}; padding-bottom: 4pt; margin-bottom: 6pt; }
.cal-month { font-family: ${fontStack(theme.headingFont)}; font-size: ${theme.baseSize * 2.4}pt; color: ${p.primary}; font-weight: 700; }
.cal-year { font-size: ${theme.baseSize * 1.3}pt; color: ${p.accent}; font-weight: 700; letter-spacing: .1em; }
.cal-note { color: ${p.secondary}; font-style: italic; margin-bottom: 6pt; }
.cal-grid { table-layout: fixed; border: 1px solid ${p.muted}66; border-radius: ${theme.radius}px; overflow: hidden; }
.cal-grid th { background: ${p.surface}; color: ${p.secondary}; font-size: 8.5pt; padding: 5pt; text-transform: uppercase; letter-spacing: .06em; }
.cal-grid td { height: calc((${size.h - 2 * m - 2.6}in) / var(--weeks)); vertical-align: top; padding: 4pt 5pt; border-top: 1px solid ${p.muted}55; border-left: 1px solid ${p.muted}33; font-weight: 600; color: ${p.primary}; font-size: 9pt; }
.blk-image { margin: 0; }
.blk-image img { width: 100%; object-fit: cover; border-radius: ${theme.radius}px; display: block; }
.blk-image figcaption { font-size: 8.5pt; color: ${p.muted}; margin-top: 3pt; text-align: center; }
.img-placeholder { border: 2px dashed ${p.muted}; border-radius: ${theme.radius}px; display: flex; align-items: center; justify-content: center; color: ${p.muted}; background: ${p.surface}55; }
.blk-divider { display: flex; align-items: center; gap: 8pt; margin: 4pt 0; }
.blk-divider span { flex: 1; height: 1px; background: ${p.muted}88; }
.blk-divider i { width: 6pt; height: 6pt; transform: rotate(45deg); background: ${p.accent}; }
/* Cover & centered layouts */
.layout-cover .content, .layout-centered .content { justify-content: center; align-items: center; text-align: center; gap: 14pt; }
.layout-cover .fit, .layout-centered .fit { align-items: center; gap: 14pt; }
.layout-cover .content > *, .layout-centered .content > * { max-width: 92%; }
.layout-cover h1 { font-size: ${theme.baseSize * 3.6}pt; }
.layout-cover h2, .layout-centered h2 { color: ${p.secondary}; font-weight: 600; }
.layout-cover p, .layout-centered p { text-align: center !important; color: ${p.secondary}; }
.layout-cover .blk-divider, .layout-centered .blk-divider { width: 50%; }
.layout-centered .blk-quote { border-left: 0; background: transparent; }
.layout-centered .blk-quote blockquote { font-size: ${theme.baseSize * 2}pt; }
/* Ornaments */
.orn { position: absolute; inset: 0; pointer-events: none; }
${ornamentCss(theme)}
${mode === "thumb" ? `body { background: transparent; } .doc { padding: 0; gap: 0; }` : ""}
`;
}

/** Eight hairlines that show the printer where to cut. They stay outside the bleed. */
function marksCss(g: ReturnType<typeof sheetGeometry>): string {
  if (g.offset === g.bleed) return "";
  const len = `${MARKS_IN - 0.05}in`, near = `${g.offset}in`;
  const at = [
    ["left", "top", "h"], ["left", "top", "v"], ["right", "top", "h"], ["right", "top", "v"],
    ["left", "bottom", "h"], ["left", "bottom", "v"], ["right", "bottom", "h"], ["right", "bottom", "v"],
  ];
  return `.marks i { position: absolute; background: #000; }\n` + at.map(([x, y, dir], i) =>
    `.marks i:nth-child(${i + 1}) { ${x}: ${dir === "h" ? 0 : near}; ${y}: ${dir === "h" ? near : 0}; width: ${dir === "h" ? len : "0.25pt"}; height: ${dir === "h" ? "0.25pt" : len}; }`).join("\n");
}

function ornamentCss(theme: Theme): string {
  const p = theme.palette;
  switch (theme.ornament) {
    case "band":
      return `.orn::before { content: ""; position: absolute; left: calc(-1 * var(--b)); right: calc(-1 * var(--b)); top: calc(-1 * var(--b)); height: calc(0.22in + var(--b)); background: ${p.primary}; }
.orn::after { content: ""; position: absolute; left: calc(-1 * var(--b)); width: calc(1.6in + var(--b)); top: 0.22in; height: 0.07in; background: ${p.accent}; }
.layout-cover .orn::before { height: calc(38% + var(--b)); background: linear-gradient(135deg, ${p.primary}, ${p.secondary}); }
.layout-cover .orn::after { top: 38%; width: calc(100% + 2 * var(--b)); height: 0.1in; }
.layout-cover .content { inset: 42% 0.9in 0.9in 0.9in; justify-content: flex-start; }`;
    case "frame":
      return `.orn::before { content: ""; position: absolute; inset: 0.32in; border: 1.5px solid ${p.accent}; }
.orn::after { content: ""; position: absolute; inset: 0.4in; border: 0.6px solid ${p.accent}88; }`;
    case "corner":
      return `.orn::before { content: ""; position: absolute; width: 2.4in; height: 2.4in; right: -0.9in; top: -0.9in; border-radius: 50%; background: ${p.surface}; }
.orn::after { content: ""; position: absolute; width: 1.6in; height: 1.6in; left: -0.6in; bottom: -0.6in; border-radius: 50%; background: ${p.accent}33; }
.layout-cover .orn::before { width: 5in; height: 5in; right: -1.6in; top: -1.6in; }`;
    case "dots":
      return `.orn::before { content: ""; position: absolute; left: calc(-1 * var(--b)); right: calc(-1 * var(--b)); top: calc(-1 * var(--b)); height: calc(0.45in + var(--b)); background-image: radial-gradient(${p.accent} 1.6px, transparent 1.8px); background-size: 14px 14px; opacity: .55; }
.layout-cover .orn::after { content: ""; position: absolute; left: calc(-1 * var(--b)); right: calc(-1 * var(--b)); bottom: calc(-1 * var(--b)); height: calc(1.2in + var(--b)); background: ${p.surface}; border-top-left-radius: 50% 40%; border-top-right-radius: 50% 40%; }`;
    default:
      return "";
  }
}

export function renderDocBody(spec: DocSpec, opts: RenderOptions): string {
  const pages = spec.pages
    .map((p, i) => ({ p, i }))
    .filter(({ i }) => !opts.pages || opts.pages.includes(i))
    .map(({ p, i }) => renderPage(p, i, spec.pages.length, spec, opts))
    .join("\n");
  return `<div class="doc">${pages}</div>`;
}

/** Several copies of one design as a single print job, each starting on its own sheet. */
export function renderCopiesHtml(copies: DocSpec[], title: string, opts: Omit<RenderOptions, "mode" | "pages">): string {
  const all = { ...opts, mode: "print" as const };
  const [first] = copies;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><title>${esc(title)}</title>
<style>${docCss(first.theme, "print", opts.fontSrc, first.print)}
.doc + .doc { break-before: page; }</style></head><body>${copies.map((c) => renderDocBody(c, all)).join("")}</body></html>`;
}

/** A print plan, drawn: each side of each sheet with its pages on it. `only` picks one side, for the preview. */
export function renderSheetsHtml(copies: DocSpec[], plan: SheetPlan, title: string, opts: Omit<RenderOptions, "mode" | "pages">, only?: { sheet: number; back: boolean }): string {
  const specs = copies.map(withoutBleed), all = { ...opts, mode: "preview" as const };
  const marks = ticks(plan).map((t) => `<i class="cut" style="left:${t.x}in;top:${t.y}in;${t.across ? `width:${TICK_IN}in;height:.4pt` : `width:.4pt;height:${TICK_IN}in`}"></i>`).join("");
  const side = (slots: Slot[], cuts: string) => `<div class="side">${slots.map((s) => {
    const spec = specs[specs.length === 1 ? 0 : s.copy], page = s.page === null ? undefined : spec?.pages[s.page];
    return page ? `<div class="slot" style="left:${s.x}in;top:${s.y}in">${renderPage(page, s.page!, spec.pages.length, spec, all)}</div>` : "";
  }).join("")}${cuts}</div>`;
  const sides = plan.sheets.flatMap((s, i) => (only && only.sheet !== i ? [] : [...(only?.back ? [] : [side(s.front, marks)]), ...(s.back && (!only || only.back) ? [side(s.back, "")] : [])]));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><title>${esc(title)}</title>
<style>${docCss(specs[0].theme, "print", opts.fontSrc, specs[0].print)}
@page { size: ${plan.w}in ${plan.h}in; margin: 0; }
.side { position: relative; width: ${plan.w}in; height: ${plan.h}in; overflow: hidden; break-after: page; background: #fff; }
.side:last-child { break-after: auto; }
.slot { position: absolute; width: ${plan.page.w}in; height: ${plan.page.h}in; overflow: hidden; }
.slot > .page { transform: scale(${plan.scale}); transform-origin: 0 0; }
.cut { position: absolute; background: #000; box-shadow: 0 0 0 .5pt #fff; }</style></head><body>${sides.join("")}</body></html>`;
}

/**
 * A complete document. It contains no script in any mode: the editor drives the
 * preview from outside (a sandboxed, same-origin frame), so document content can
 * never run code in the app.
 */
export function renderDocHtml(spec: DocSpec, opts: RenderOptions): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><title>${esc(spec.title)}</title>
<style id="pl-css">${docCss(spec.theme, opts.mode, opts.fontSrc, spec.print)}</style></head><body><div id="pl-root">${renderDocBody(spec, opts)}</div></body></html>`;
}
