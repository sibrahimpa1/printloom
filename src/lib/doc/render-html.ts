import type { Block, DocSpec, Page, Theme } from "./types";
import { FONTS, fontStack } from "./themes";

/**
 * One renderer for every surface: the editor's live preview (iframe srcDoc),
 * the template thumbnails and the PDF export (headless Chrome prints this HTML).
 * Because preview and PDF share the exact same markup and CSS, what users see
 * while editing is what they download.
 */

export interface RenderOptions {
  mode: "preview" | "print" | "thumb";
  /** Highlight + make blocks clickable in the editor. */
  selectedBlockId?: string | null;
  /** Resolve an image block to a URL (asset route in preview, data: URI in print). */
  resolveImage?: (block: Extract<Block, { type: "image" }>) => string | undefined;
  /** Only render these page indexes (thumbnails). */
  pages?: number[];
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

const MARGINS = { narrow: 0.5, normal: 0.75, wide: 1 } as const;

export function googleFontsHref(theme: Theme): string {
  const fams = Array.from(new Set([theme.headingFont, theme.bodyFont]))
    .filter((f) => FONTS.some((x) => x.name === f))
    .map((f) => `family=${encodeURIComponent(f).replace(/%20/g, "+")}:ital,wght@0,400;0,600;0,700;1,400`);
  return `https://fonts.googleapis.com/css2?${fams.join("&")}&display=swap`;
}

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
  const attrs = `data-block="${esc(b.id)}" class="blk blk-${b.type}${opts.selectedBlockId === b.id ? " is-selected" : ""}"`;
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
      const src = opts.resolveImage?.(b) ?? b.url;
      const img = src
        ? `<img src="${esc(src)}" alt="${esc(b.caption)}" style="height:${b.height}px"/>`
        : `<div class="img-placeholder" style="height:${b.height}px">Image</div>`;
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
  return `<section class="page layout-${p.layout}" data-page="${esc(p.id)}" data-index="${i}" data-total="${total}"><div class="orn"></div><div class="content">${content}</div>${footer}</section>`;
}

export function docCss(theme: Theme, mode: RenderOptions["mode"]): string {
  const p = theme.palette;
  const size = PAGE_SIZES[theme.pageSize];
  const m = MARGINS[theme.margins];
  const print = mode === "print";
  return `
@page { size: ${size.css}; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { background: ${print ? p.background : "#e9e7e2"}; font-family: ${fontStack(theme.bodyFont)}; color: ${p.text}; font-size: ${theme.baseSize}pt; line-height: 1.55; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.doc { display: flex; flex-direction: column; align-items: center; gap: ${print ? 0 : 28}px; padding: ${print ? 0 : 28}px 0; }
.page { position: relative; width: ${size.w}in; height: ${size.h}in; background: ${p.background}; overflow: hidden; ${print ? "page-break-after: always; break-after: page;" : "box-shadow: 0 10px 30px rgba(20,20,40,.12), 0 1px 3px rgba(20,20,40,.08);"} }
.page:last-child { page-break-after: auto; break-after: auto; }
.content { position: absolute; inset: ${m}in ${m}in ${m + 0.35}in ${m}in; display: flex; flex-direction: column; gap: 10pt; overflow: hidden; }
.cols { column-count: 2; column-gap: 0.35in; }
.cols > .blk { break-inside: avoid; margin-bottom: 10pt; }
footer { position: absolute; left: ${m}in; right: ${m}in; bottom: ${m * 0.55}in; display: flex; justify-content: space-between; font-size: 8pt; color: ${p.muted}; letter-spacing: .08em; text-transform: uppercase; border-top: 1px solid ${p.surface}; padding-top: 6pt; }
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
.blk-callout[data-tone="warning"] { background: #FFF4E5; border-color: #F5A62355; }
.blk-callout .callout-title { font-weight: 700; color: ${p.primary}; margin-bottom: 2pt; font-family: ${fontStack(theme.headingFont)}; }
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
/* Editor affordances */
${mode === "preview" ? `.blk { cursor: pointer; outline: 2px solid transparent; outline-offset: 3px; border-radius: 4px; transition: outline-color .12s; }
.blk:hover { outline-color: ${p.accent}66; }
.blk.is-selected { outline-color: ${p.accent}; }` : ""}
${mode === "thumb" ? `body { background: transparent; } .doc { padding: 0; gap: 0; }` : ""}
`;
}

function ornamentCss(theme: Theme): string {
  const p = theme.palette;
  switch (theme.ornament) {
    case "band":
      return `.orn::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 0.22in; background: ${p.primary}; }
.orn::after { content: ""; position: absolute; left: 0; width: 1.6in; top: 0.22in; height: 0.07in; background: ${p.accent}; }
.layout-cover .orn::before { height: 38%; background: linear-gradient(135deg, ${p.primary}, ${p.secondary}); }
.layout-cover .orn::after { top: 38%; width: 100%; height: 0.1in; }
.layout-cover .content { inset: 42% 0.9in 0.9in 0.9in; justify-content: flex-start; }`;
    case "frame":
      return `.orn::before { content: ""; position: absolute; inset: 0.32in; border: 1.5px solid ${p.accent}; }
.orn::after { content: ""; position: absolute; inset: 0.4in; border: 0.6px solid ${p.accent}88; }`;
    case "corner":
      return `.orn::before { content: ""; position: absolute; width: 2.4in; height: 2.4in; right: -0.9in; top: -0.9in; border-radius: 50%; background: ${p.surface}; }
.orn::after { content: ""; position: absolute; width: 1.6in; height: 1.6in; left: -0.6in; bottom: -0.6in; border-radius: 50%; background: ${p.accent}33; }
.layout-cover .orn::before { width: 5in; height: 5in; right: -1.6in; top: -1.6in; }`;
    case "dots":
      return `.orn::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 0.45in; background-image: radial-gradient(${p.accent} 1.6px, transparent 1.8px); background-size: 14px 14px; opacity: .55; }
.layout-cover .orn::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 1.2in; background: ${p.surface}; border-top-left-radius: 50% 40%; border-top-right-radius: 50% 40%; }`;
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

export function renderDocHtml(spec: DocSpec, opts: RenderOptions): string {
  const t = spec.theme;
  const editorScript = opts.mode === "preview"
    ? `<script>
document.addEventListener("click", function (e) {
  var el = e.target.closest("[data-block]"); var pg = e.target.closest("[data-page]");
  parent.postMessage({ source: "printloom-preview", blockId: el ? el.getAttribute("data-block") : null, pageId: pg ? pg.getAttribute("data-page") : null }, "*");
});
window.addEventListener("message", function (e) {
  var d = e.data || {};
  if (d.type === "render") {
    // Live update without reloading the iframe, so scroll position and fonts are kept.
    document.getElementById("pl-css").textContent = d.css;
    var f = document.getElementById("pl-fonts"); if (f.getAttribute("href") !== d.fonts) f.setAttribute("href", d.fonts);
    document.getElementById("pl-root").innerHTML = d.body;
    fit();
  }
  if (d.scrollTo) { var t = document.querySelector('[data-block="' + d.scrollTo + '"]') || document.querySelector('[data-page="' + d.scrollTo + '"]'); if (t) t.scrollIntoView({ block: "center", behavior: "smooth" }); }
});
function fit() {
  var pg = document.querySelector(".page"); if (!pg) return;
  var z = Math.min(1, (window.innerWidth - 48) / pg.offsetWidth);
  document.getElementById("pl-root").style.zoom = z;
}
window.addEventListener("resize", fit); fit();
parent.postMessage({ source: "printloom-preview", ready: true }, "*");
</script>`
    : "";
  return `<!doctype html><html><head><meta charset="utf-8"/><title>${esc(spec.title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"/><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
<link id="pl-fonts" rel="stylesheet" href="${googleFontsHref(t)}"/>
<style id="pl-css">${docCss(t, opts.mode)}</style></head><body><div id="pl-root">${renderDocBody(spec, opts)}</div>${editorScript}</body></html>`;
}
