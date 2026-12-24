import { afterAll, describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { applyFix, checkDocument, fixAll, type Issue } from "@/lib/doc/preflight";
import { STYLE_PRESETS } from "@/lib/doc/themes";
import { contrast } from "@/lib/doc/color";
import { overflowing, type PageBox } from "@/lib/doc/measure";
import type { Block, DocSpec } from "@/lib/doc/types";
import { docSpecSchema } from "@/lib/doc/types";
import { closeBrowser, renderPdf } from "@/lib/export/pdf";
import { withLayout } from "@/lib/export/measure";
import { chromeUp, doc, themeOf } from "./helpers";

afterAll(closeBrowser);
const today = new Date(2026, 5, 15);
const rules = (issues: Issue[]) => issues.map((i) => i.rule);
const p = (id: string, text = "Some ordinary text."): Block => ({ id, type: "paragraph", text });
const long = "Plain words that fill the line and wrap to the next one. ".repeat(12);

/** Hand-made layout: an 8.5 × 11 page whose content area runs from 1in to 10in. */
const box = (id: string, blocks: [string, number, number][]): PageBox => ({ id, content: { left: 1, top: 1, right: 7.5, bottom: 10 }, blocks: blocks.map(([b, top, bottom]) => ({ id: b, left: 1, right: 7.5, top, bottom })) });

describe("print check rules", () => {
  it("finds the block that runs off the paper and moves it, taking its heading along", () => {
    const spec = doc([p("a"), { id: "h", type: "heading", level: 2, text: "Next part" }, p("b")]);
    const layout = [box("p1", [["a", 1, 8], ["h", 8.5, 9], ["b", 9.2, 13]])];
    const [issue] = checkDocument({ spec, layout, today });
    expect(issue).toMatchObject({ rule: "overflow", severity: "error", pageId: "p1", blockId: "b", fix: "Continue on a new page" });
    const fixed = applyFix({ spec, layout, today }, issue);
    expect(fixed.pages.map((x) => x.blocks.map((b) => b.id))).toEqual([["a"], ["h", "b"]]);
  });

  it("splits a long table between rows and repeats its headings", () => {
    const rows = Array.from({ length: 20 }, (_, i) => [`row ${i}`]);
    const spec = doc([{ id: "t", type: "table", columns: ["Task"], rows }]);
    const layout = [box("p1", [["t", 1, 19]])];
    const fixed = applyFix({ spec, layout, today }, checkDocument({ spec, layout, today })[0]);
    const tables = fixed.pages.map((x) => x.blocks[0] as Extract<Block, { type: "table" }>);
    expect(tables).toHaveLength(2);
    expect(tables.flatMap((t) => t.rows)).toEqual(rows);
    expect(tables[1].columns).toEqual(["Task"]);
  });

  it("shrinks a page that is only a little too long", () => {
    const spec = doc([p("a"), p("b")]);
    const layout = [box("p1", [["a", 1, 5], ["b", 5.2, 10.4]])];
    const issue = checkDocument({ spec, layout, today })[0];
    expect(issue.fix).toMatch(/^Shrink to 9\d%$/);
    expect(applyFix({ spec, layout, today }, issue).pages[0].fit).toBeCloseTo(0.93, 1);
  });

  it("judges resolution at the printed size and by where it is printed", () => {
    const spec = doc([{ id: "i", type: "image", assetId: "00000000-0000-4000-8000-000000000000", height: 288 }], { print: { target: "shop", bleed: true, marks: false } });
    const layout = [box("p1", [["i", 1, 4]])]; // 6.5in wide, 3in high
    const images = { "00000000-0000-4000-8000-000000000000": { width: 1300, height: 900 } };
    const [issue] = checkDocument({ spec, layout, images, today });
    expect(issue).toMatchObject({ rule: "resolution", severity: "warning", title: "Image on page 1 is 200 dpi" });
    const fixed = applyFix({ spec, layout, images, today }, issue);
    expect(fixed.pages[0].blocks[0]).toMatchObject({ widthPct: 66, height: 192 });
    expect(rules(checkDocument({ spec: { ...spec, print: { target: "screen", bleed: false, marks: false } }, layout, images, today }))).not.toContain("resolution");
    expect(rules(checkDocument({ spec, layout, images: { "00000000-0000-4000-8000-000000000000": { width: null, height: null } }, today }))).not.toContain("resolution"); // SVG
  });

  it("adjusts a faint colour just enough, keeping its hue", () => {
    const theme = themeOf("minimal");
    const spec = doc([p("a")], { theme: { ...theme, palette: { ...theme.palette, text: "#9DB4D6" } } });
    const issue = checkDocument({ spec, layout: [], today }).find((i) => i.id === "contrast:text")!;
    const { text } = applyFix({ spec, layout: [], today }, issue).theme.palette;
    expect(contrast(text, "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(text, "#FFFFFF")).toBeLessThan(5);
    expect(parseInt(text.slice(5), 16)).toBeGreaterThan(parseInt(text.slice(1, 3), 16)); // still blue
  });

  it("has nothing to say about the colours of the built-in styles", () => {
    const blocks: Block[] = [{ id: "h", type: "heading", level: 1, text: "Hi" }, { id: "c", type: "callout", tone: "tip", title: "", text: "x" }, { id: "l", type: "lines", count: 3, label: "Notes" }, { id: "t", type: "table", columns: ["A"], rows: [["1"]] }];
    for (const { id, theme } of STYLE_PRESETS) expect(checkDocument({ spec: doc(blocks, { theme }), layout: [] }).filter((i) => i.rule === "contrast").map((i) => `${id}: ${i.title}`)).toEqual([]);
  });

  it("moves an expired calendar forward as a set", () => {
    const cal = (id: string, year: number, month: number): Block => ({ id, type: "calendar", year, month });
    const spec = doc([cal("a", 2025, 11), cal("b", 2025, 12), cal("c", 2026, 1)]);
    const issue = checkDocument({ spec, layout: [], today }).find((i) => i.rule === "old-calendar")!;
    expect(issue.title).toBe("Calendar starts in November 2025");
    expect(applyFix({ spec, layout: [], today }, issue).pages[0].blocks).toMatchObject([{ year: 2026, month: 7 }, { year: 2026, month: 8 }, { year: 2026, month: 9 }]);
    expect(rules(checkDocument({ spec: doc([cal("a", 2026, 5), cal("b", 2026, 6)]), layout: [], today }))).not.toContain("old-calendar");
  });

  it("catches codes without a value, placeholders, empty images and blank pages", () => {
    const spec = doc([p("a", "Dear {{First name}},"), p("b", "Write something here…"), { id: "c", type: "image", height: 100 }]);
    spec.pages.push({ id: "p2", layout: "standard", blocks: [] });
    const found = rules(checkDocument({ spec, layout: [], today }));
    for (const r of ["variable", "placeholder", "missing-image", "blank-page"]) expect(found).toContain(r);
    expect(rules(checkDocument({ spec: { ...spec, variables: [{ name: "first_name", sample: "Maya" }] }, layout: [], today }))).not.toContain("variable");
  });

  it("asks for bleed only when colour reaches the edge of a trimmed page", () => {
    const at = (style: string, target: "shop" | "home") => rules(checkDocument({ spec: doc([p("a")], { theme: themeOf(style), print: { target, bleed: false, marks: false } }), layout: [], today }));
    expect(at("corporate", "shop")).toContain("bleed");
    expect(at("minimal", "shop")).not.toContain("bleed");
    expect(at("corporate", "home")).not.toContain("bleed");
  });
});

describe("with a real browser", () => {
  const images = new Map<string, string>();
  const run = (spec: DocSpec) => withLayout(spec, images, (measure) => fixAll(spec, measure, { today }));

  it("fixes a document that is far too long without losing a word", async (ctx) => {
    if (!chromeUp()) ctx.skip();
    const items = Array.from({ length: 60 }, (_, i) => `Thing number ${i}`);
    const spec = doc([{ id: "h", type: "heading", level: 1, text: "Packing" }, ...Array.from({ length: 9 }, (_, i) => p(`p${i}`, long)), { id: "list", type: "checklist", items }]);
    const { spec: fixed, left } = await run(spec);
    expect(docSpecSchema.safeParse(fixed).success).toBe(true);
    expect(rules(left)).not.toContain("overflow");
    expect(fixed.pages.length).toBeGreaterThan(2);
    const blocks = fixed.pages.flatMap((x) => x.blocks);
    expect(blocks.filter((b) => b.type === "paragraph")).toHaveLength(9);
    expect(blocks.flatMap((b) => (b.type === "checklist" ? b.items : []))).toEqual(items);
    const layout = await withLayout(fixed, images, (measure) => measure(fixed));
    expect(layout.flatMap(overflowing)).toEqual([]);
  });

  it("notices a single word that is wider than the page", async (ctx) => {
    if (!chromeUp()) ctx.skip();
    const spec = doc([{ id: "h", type: "heading", level: 1, text: "Wolfeschlegelsteinhausenbergerdorff-Featherstonehaugh" }], { pages: [{ id: "p1", layout: "cover", blocks: [{ id: "h", type: "heading", level: 1, text: "Wolfeschlegelsteinhausenbergerdorff-Featherstonehaugh" }] }] });
    const layout = await withLayout(spec, images, (measure) => measure(spec));
    expect(overflowing(layout[0]).map((b) => b.id)).toEqual(["h"]);
    const { spec: fixed, left } = await run(spec);
    expect(fixed.pages[0].fit).toBeLessThan(1);
    expect(rules(left)).not.toContain("overflow");
  });

  it("writes bleed and crop marks with the right boxes, one sheet per page", async (ctx) => {
    if (!chromeUp()) ctx.skip();
    const spec = doc([p("a")], { theme: { ...themeOf("corporate"), pageSize: "a4" }, print: { target: "shop", bleed: true, marks: true } });
    spec.pages.push({ id: "p2", layout: "cover", blocks: [p("b")] });
    const pdf = await PDFDocument.load(await renderPdf(spec));
    expect(pdf.getPageCount()).toBe(2);
    const [page] = pdf.getPages();
    const inches = (n: number) => Math.round((n / 72) * 100) / 100;
    expect(page.getMediaBox().width / 72).toBeCloseTo(8.27 + 0.75, 1);
    expect(page.getMediaBox().height / 72).toBeCloseTo(11.69 + 0.75, 1);
    expect(page.getTrimBox()).toMatchObject({ x: 27, y: 27 });
    expect(inches(page.getTrimBox().width)).toBe(8.27);
    expect(inches(page.getBleedBox().x)).toBe(0.25);
    const plain = await PDFDocument.load(await renderPdf({ ...spec, print: undefined }));
    expect(plain.getPageCount()).toBe(2);
  });
});
