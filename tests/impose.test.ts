import { afterAll, describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { layoutOf, planSheets, plainSheets, type Slot } from "@/lib/doc/impose";
import { renderSheetsHtml } from "@/lib/doc/render-html";
import type { Block, DocSpec, PrintLayout } from "@/lib/doc/types";
import { docSpecSchema } from "@/lib/doc/types";
import { closeBrowser, renderSheetsPdf, withDocPage } from "@/lib/export/pdf";
import { chromeUp, doc } from "./helpers";

afterAll(closeBrowser);
const layout = (kind: PrintLayout["kind"], over: Partial<PrintLayout> = {}): PrintLayout => ({ kind, paper: "same", sides: 2, copies: 1, ...over });
const book = (n: number, over: Partial<DocSpec> = {}) => doc([], { pages: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, layout: "standard" as const, blocks: [{ id: `b${i}`, type: "paragraph", text: `Page ${i + 1}` } as Block] })), ...over });
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** Fold the printed sheets into each other and turn the pages, the way a reader does. */
function read(sheets: { front: Slot[]; back: Slot[] | null }[]): (number | null)[] {
  const right = (s: Slot[]) => s.reduce((a, b) => (a.x > b.x ? a : b)).page, left = (s: Slot[]) => s.reduce((a, b) => (a.x < b.x ? a : b)).page;
  return [...sheets.flatMap((s) => [right(s.front), left(s.back!)]), ...sheets.slice().reverse().flatMap((s) => [right(s.back!), left(s.front)])];
}

describe("print layouts", () => {
  it.each([1, 3, 4, 5, 8, 13, 20])("folds %i pages into a booklet that reads in order", (n) => {
    const { sheets } = planSheets(n, 1, layout("booklet"), "a4");
    expect(sheets).toHaveLength(Math.ceil(n / 4));
    expect(read(sheets)).toEqual(Array.from({ length: Math.ceil(n / 4) * 4 }, (_, i) => (i < n ? i : null)));
  });

  it.each([["two", 1, 7, 1], ["two", 2, 9, 2], ["four", 2, 18, 2], ["four", 3, 5, 2], ["four", 1, 6, 1], ["four", 1, 1, 1]] as const)("cuts %s-up sheets of %i pages and %i copies into piles that stack in order", (kind, pages, copies, sides) => {
    const plan = planSheets(pages, copies, layout(kind, { sides }), "letter");
    const cells = kind === "two" ? 2 : 4, leaves = Math.ceil(pages / sides);
    const stacked = Array.from({ length: cells }, (_, cell) => plan.sheets.flatMap((s) => s.front.filter((x) => x.cell === cell))).flat();
    expect(stacked.map((s) => [s.copy, s.page])).toEqual(Array.from({ length: copies * leaves }, (_, i) => [Math.floor(i / leaves), (i % leaves) * sides]));
    expect(plan.sheets).toHaveLength(Math.ceil((copies * leaves) / cells));
    for (const s of plan.sheets) {
      expect(s.back?.length ?? 0).toBe(sides === 2 ? s.front.length : 0);
      // Turned over sideways, every back lies behind its own front.
      for (const f of s.front) if (s.back) {
        const b = s.back.find((x) => near(plan.w - x.x - plan.page.w, f.x) && near(x.y, f.y))!;
        expect([b.copy, b.page]).toEqual([f.copy, f.page! + 1 < pages ? f.page! + 1 : null]);
      }
    }
  });

  it("keeps every page on the paper, never enlarged and never overlapping", () => {
    for (const size of ["a4", "letter"] as const) for (const paper of ["same", "double"] as const) for (const kind of ["booklet", "two", "four"] as const) {
      const plan = planSheets(8, 4, layout(kind, { paper }), size);
      expect(plan.scale).toBeLessThanOrEqual(1);
      for (const s of plan.sheets) for (const side of [s.front, s.back!]) for (const [i, a] of side.entries()) {
        expect(a.x > -0.001 && a.y > -0.001 && a.x + plan.page.w < plan.w + 0.001 && a.y + plan.page.h < plan.h + 0.001).toBe(true);
        for (const b of side.slice(i + 1)) expect(a.x + plan.page.w <= b.x + 0.001 || b.x + plan.page.w <= a.x + 0.001 || a.y + plan.page.h <= b.y + 0.001 || b.y + plan.page.h <= a.y + 0.001).toBe(true);
      }
    }
    expect(planSheets(8, 1, layout("booklet", { paper: "double" }), "letter").scale).toBe(1);
  });

  it("knows how to turn the paper, where to cut and what it saves", () => {
    expect([planSheets(8, 1, layout("booklet"), "a4").flip, planSheets(2, 4, layout("four"), "a4").flip, planSheets(1, 4, layout("two", { sides: 1 }), "a4").flip]).toEqual(["short", "long", null]);
    expect(planSheets(2, 4, layout("four"), "a4").cuts).toHaveLength(2);
    expect(planSheets(2, 4, layout("two"), "letter").cuts.map((c) => c.across)).toEqual([false, true, true]); // two Letter pages leave a strip above and below
    const plan = planSheets(2, 18, layout("four"), "a4");
    expect([plan.sheets.length, plainSheets(2, 18, plan)]).toEqual([5, 18]);
  });

  it("suggests a booklet for a long product and cards for a short one, and keeps the choice with the product", () => {
    expect([layoutOf(book(8)).kind, layoutOf(book(2))]).toEqual(["booklet", layout("four", { copies: 4 })]);
    const chosen = book(8, { print: { target: "home", bleed: false, marks: false, layout: layout("two", { copies: 3 }) } });
    expect(layoutOf(docSpecSchema.parse(chosen))).toEqual(layout("two", { copies: 3 }));
    expect(docSpecSchema.safeParse({ ...chosen, print: { ...chosen.print, layout: { ...layout("two"), copies: 501 } } }).success).toBe(false);
  });

  it("draws the browser's sheets where the plan puts them, with text escaped", async (ctx) => {
    if (!chromeUp()) ctx.skip();
    const spec = book(8, { title: "<b>Zine" }), plan = planSheets(8, 1, layout("booklet"), "letter");
    const html = renderSheetsHtml([spec], plan, spec.title, { fontSrc: () => "data:," });
    expect(html).toContain("<title>&lt;b&gt;Zine</title>");
    const boxes = await withDocPage(html, { width: 1056, height: 816 }, (page) => page.evaluate(`[...document.querySelectorAll(".side")].map((s) => { const o = s.getBoundingClientRect(); return [...s.querySelectorAll(".page")].map((p) => { const r = p.getBoundingClientRect(); return [Number(p.dataset.index), (r.left - o.left) / 96, (r.top - o.top) / 96, r.width / 96, r.height / 96]; }); })`)) as number[][][];
    const planned = plan.sheets.flatMap((s) => [s.front, s.back!]).map((side) => side.map((s) => [s.page!, s.x, s.y, plan.page.w, plan.page.h]));
    expect(boxes.length).toBe(planned.length);
    boxes.forEach((side, i) => side.forEach((b, k) => b.forEach((v, j) => expect(v).toBeCloseTo(planned[i][k][j], 1))));
    // The browser prints as many sheets of the right size as the plan has sides.
    const pdf = await withDocPage(html, { width: 1056, height: 816 }, async (page) => PDFDocument.load(await page.pdf({ preferCSSPageSize: true, printBackground: true })));
    expect(pdf.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())])).toEqual(Array(4).fill([792, 612]));
  });

  it("makes a PDF that tells the printer how to turn it, and stays small for many copies", async (ctx) => {
    if (!chromeUp()) ctx.skip();
    const make = (copies: number) => renderSheetsPdf(book(2, { print: { target: "shop", bleed: true, marks: true, layout: layout("four", { copies }) } }));
    const [few, many] = [await make(4), await make(400)];
    const pdf = await PDFDocument.load(many);
    expect(pdf.getPageCount()).toBe(200);
    expect([Math.round(pdf.getPage(0).getWidth()), Math.round(pdf.getPage(0).getHeight())]).toEqual([612, 792]);
    expect(String(pdf.catalog.getViewerPreferences()?.getDuplex())).toBe("DuplexFlipLongEdge");
    expect(few.length).toBeLessThan(many.length);
    expect(many.length).toBeLessThan(200_000); // the page is stored once and placed 400 times
  });
});
