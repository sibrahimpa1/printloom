import { afterAll, describe, expect, it } from "vitest";
import JSZip from "jszip";
import { entitlementFor } from "@/lib/billing/plans";
import { contrast } from "@/lib/doc/color";
import { mergeDocuments } from "@/lib/doc/diff";
import { EditHistory, outlivesPage, refusal } from "@/lib/edit-history";
import { decodeList, fileNames, matchColumns, parseCsv, personalise } from "@/lib/doc/personalise";
import { applyFix, checkDocument, fixAll } from "@/lib/doc/preflight";
import { renderDocHtml } from "@/lib/doc/render-html";
import { fillDocument, variableName, variablesUsed } from "@/lib/doc/text";
import { docSpecSchema, type Block, type DocSpec } from "@/lib/doc/types";
import { renderDocx } from "@/lib/export/docx";
import { closeBrowser } from "@/lib/export/pdf";
import { fileSlug, savedTitle, validateSpec } from "@/lib/project-rules";
import { buildSheetSpec, BLUEPRINTS } from "@/lib/sheet/blueprints";
import { applySheetFix, checkWorkbook } from "@/lib/sheet/check";
import { evaluateSpec } from "@/lib/sheet/evaluate";
import { isoDate } from "@/lib/sheet/number";
import { cellText, typedCell } from "@/lib/sheet/typing";
import type { Cell, SheetSpec } from "@/lib/sheet/types";
import { chromeUp, doc, themeOf } from "./helpers";

afterAll(closeBrowser);
const p = (id: string, text: string): Block => ({ id, type: "paragraph", text });
const nothing = () => [];

describe("customer lists from the real world", () => {
  it("refuses a value it would have to cut", () => {
    expect(() => parseCsv(`Name,Note\nAna,Short\nBo,${"x".repeat(301)}`)).toThrow("Row 3");
    expect(parseCsv(`Name\n${"x".repeat(300)}`).rows[0][0]).toHaveLength(300);
  });
  it("skips the separator line Excel writes", () => {
    expect(parseCsv("sep=;\r\nName;City\r\nAna;Oslo")).toEqual({ headers: ["Name", "City"], rows: [["Ana", "Oslo"]] });
  });
  it("knows variables in any alphabet", () => {
    const spec = doc([p("a", "Здраво {{ Име }}, 你好 {{姓名}}")], { variables: [{ name: "име", sample: "Јован" }] });
    expect(variablesUsed(spec)).toEqual(["име", "姓名"]);
    expect(docSpecSchema.safeParse(spec).success).toBe(true);
    expect(matchColumns(["име", "姓名"], ["姓名", "ИМЕ"])).toEqual({ име: 1, 姓名: 0 });
    expect(JSON.stringify(fillDocument(spec, { име: "Ана", 姓名: "王芳" }).pages)).toContain("Здраво Ана, 你好 王芳");
    expect(checkDocument({ spec, layout: [] }).map((i) => i.title)).toEqual(["{{姓名}} has no value"]);
    expect([variableName("First name"), variableName("Číslo"), variableName("2nd guest"), variableName("🎉")]).toEqual(["first_name", "cislo", "v_2nd_guest", ""]);
  });
  it("copes with a variable called constructor", async () => {
    const spec = doc([p("a", "Built by {{constructor}}")]);
    expect(matchColumns(["constructor"], ["Constructor"])).toEqual({ constructor: 0 });
    expect(await personalise(spec, {}, nothing)).toMatchObject({ status: "problem", note: "No constructor" });
    expect(fileNames("{{constructor}} card", [{}])).toEqual(["card"]);
  });
  it("names files after people, not after gaps in the alphabet", () => {
    expect(fileNames("{{n}}", ["Søren", "Łukasz", "Đorđe", "Straße", "Јелена", "王芳", "🎉"].map((n) => ({ n })))).toEqual(["soren", "lukasz", "dorde", "strasse", "јелена", "王芳", "copy-7"]);
    expect([fileSlug("Život na selu"), fileSlug("Наша кухиња")]).toEqual(["zivot-na-selu", "наша-кухиња"]);
  });
});

describe("print check, second look", () => {
  it("takes out the placeholder and leaves the customer's own items", async () => {
    const own: Block = { id: "c", type: "checklist", items: ["Buy bread", "First task", "Call Ana"] };
    const spec = doc([own, { id: "t", type: "tracker", title: "Habit tracker", rows: ["Read", "Habit 2"], columns: ["M"] }, { id: "k", type: "callout", title: "Parking", text: "Add a helpful tip here.", tone: "tip" }, { id: "l", type: "list", items: ["First point", "Second point"] }]);
    const { spec: fixed, left } = await fixAll(spec, nothing);
    expect(fixed.pages[0].blocks).toEqual([{ ...own, items: ["Buy bread", "Call Ana"] }, { id: "t", type: "tracker", title: "Habit tracker", rows: ["Read"], columns: ["M"] }, { id: "k", type: "callout", title: "Parking", text: "", tone: "tip" }]);
    expect(left).toEqual([]);
  });
  it("sees a code in the title, which every page footer prints", () => {
    expect(checkDocument({ spec: doc([p("a", "Hi")], { title: "Plan for {{guest}}" }), layout: [] }).map((i) => [i.rule, i.title])).toEqual([["variable", "{{guest}} has no value"]]);
  });
  it("measures an image on a scaled page at the size it is printed", () => {
    const spec = doc([{ id: "i", type: "image", assetId: "00000000-0000-4000-8000-000000000001", height: 480 }], { print: { target: "shop", bleed: false, marks: false } });
    spec.pages[0].fit = 0.6;
    // Printed 4.2 in wide and 3 in high.
    const layout = [{ id: "p1", content: { left: 0.75, top: 0.75, right: 7.75, bottom: 9.9 }, blocks: [{ id: "i", left: 0.75, top: 0.75, right: 4.95, bottom: 3.75 }] }];
    const images = { "00000000-0000-4000-8000-000000000001": { width: 1300, height: 930 } };
    expect(checkDocument({ spec, layout, images }).filter((i) => i.rule === "resolution")).toEqual([]);
  });
  it("keeps warnings readable on dark designs", () => {
    const theme = themeOf("dark-luxe");
    const css = renderDocHtml(doc([{ id: "w", type: "callout", tone: "warning", title: "Hot", text: "Careful" }], { theme }), { mode: "print" });
    const ink = /data-tone="warning"\] \{[^}]*[ ;]color: (#[0-9a-fA-F]{6})/.exec(css)?.[1] ?? theme.palette.text;
    expect(contrast(ink, "#FFF4E5")).toBeGreaterThanOrEqual(4.5);
  });
  it("keeps a long title on one line of the footer", async (ctx) => {
    if (!chromeUp()) ctx.skip();
    const spec = doc([p("a", "Hi")], { title: "A very long product title that goes on ".repeat(6) });
    const { withDocPage } = await import("@/lib/export/pdf");
    const height = await withDocPage(renderDocHtml(spec, { mode: "print", fontSrc: () => "data:," }), { width: 816, height: 1056 }, (page) => page.evaluate("document.querySelector('footer').offsetHeight") as Promise<number>);
    expect(height).toBeLessThan(36);
  });
  it("does not fix what is already right", () => {
    const spec = doc([p("a", "Hi")]);
    expect(applyFix({ spec, layout: [] }, { id: "x", rule: "placeholder", severity: "warning", title: "", detail: "", fix: "Remove it", pageId: "p1", blockId: "gone" })).toEqual(spec);
  });
});

describe("two tabs", () => {
  it("never merges a document down to no pages", () => {
    const base = doc([], { pages: [{ id: "p1", layout: "standard", blocks: [p("a", "One")] }, { id: "p2", layout: "standard", blocks: [p("b", "Two")] }] });
    const only = (i: number): DocSpec => ({ ...base, pages: [base.pages[i]] });
    const m = mergeDocuments(base, only(0), only(1));
    expect(m.spec.pages.map((x) => x.id)).toEqual(["p1"]);
    expect(m.conflicts).toEqual(["Page"]);
  });
});

describe("saving", () => {
  it("keeps the name when the title box is empty", () => {
    expect([savedTitle(undefined, { title: "" }, "Planner"), savedTitle(undefined, { title: "  " }, "Planner"), savedTitle(undefined, { title: "New" }, "Planner")]).toEqual(["Planner", "Planner", "New"]);
  });
  it("drops characters the database can't store", () => {
    const out = validateSpec("document", doc([p("a", "Tab\u0000le \ud83d for two")], { title: "A\u0000B" })) as DocSpec;
    expect([out.title, (out.pages[0].blocks[0] as { text: string }).text.isWellFormed(), JSON.stringify(out).includes("\\u0000")]).toEqual(["AB", true, false]);
  });
});

describe("billing dates", () => {
  const year = (from: string, now: string) => {
    const start = new Date(from), end = new Date(start);
    end.setUTCFullYear(end.getUTCFullYear() + 1);
    const e = entitlementFor([{ status: "active", plan: "creator", interval: "year", currentPeriodStart: start, currentPeriodEnd: end, cancelAtPeriodEnd: false }], new Date(now));
    return [e.periodStart, e.periodEnd].map((d) => d.toISOString().slice(0, 10));
  };
  it("resets an annual plan's credits on the last day of a short month", () => {
    expect(year("2026-01-31T00:00:00Z", "2026-03-01T12:00:00Z")).toEqual(["2026-02-28", "2026-03-31"]);
    expect(year("2026-01-31T00:00:00Z", "2026-05-15T12:00:00Z")).toEqual(["2026-04-30", "2026-05-31"]);
    expect(year("2026-03-20T00:00:00Z", "2026-11-15T12:00:00Z")).toEqual(["2026-10-20", "2026-11-20"]);
  });
});

describe("Word files", () => {
  const png = (width: number, height: number) => {
    const b = Buffer.alloc(64);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    b.writeUInt32BE(width, 16);
    b.writeUInt32BE(height, 20);
    return new Uint8Array(b);
  };
  const xml = async (spec: DocSpec, data?: Uint8Array, mime = "image/png") => (await JSZip.loadAsync(await renderDocx(spec, async () => (data ? { mime, data } : null)))).file("word/document.xml")!.async("string");
  const image = (over = {}): Block => ({ id: "i", type: "image", assetId: "00000000-0000-4000-8000-000000000001", height: 200, ...over });

  it("starts every numbered list at 1", async () => {
    const list = (id: string): Block => ({ id, type: "list", ordered: true, items: ["One", "Two"] });
    const ids = [...(await xml(doc([list("a"), p("m", "then"), list("b")]))).matchAll(/<w:numId w:val="(\d+)"/g)].map((m) => m[1]);
    expect(ids).toHaveLength(4);
    expect([ids[0] === ids[1], ids[2] === ids[3], ids[1] === ids[2]]).toEqual([true, true, false]);
  });
  it("keeps a picture's proportions and chosen width", async () => {
    const size = async (b: Block, w: number, h: number) => { const m = /<wp:extent cx="(\d+)" cy="(\d+)"/.exec(await xml(doc([b]), png(w, h)))!; return [Number(m[1]) / 9525, Number(m[2]) / 9525]; };
    const [w, h] = await size(image(), 400, 800);
    expect(w / h).toBeCloseTo(0.5, 1);
    const [half] = await size(image({ widthPct: 50, height: 900 }), 1600, 400);
    expect(half).toBeLessThan(345);
  });
  it("says so when Word can't hold a picture", async () => {
    expect(await xml(doc([image({ caption: "The barn" })]), png(10, 10), "image/webp")).toContain("The barn");
  });
  it("prints dark text whatever the dark paper's hue", async () => {
    const theme = themeOf("dark-luxe");
    const out = await xml(doc([p("a", "Read me")], { theme: { ...theme, palette: { ...theme.palette, background: "#5a1020", text: "#fff5e8" } } }));
    expect(out.toLowerCase()).not.toContain("fff5e8");
  });
  it("doesn't carry a page number onto a centred page", async () => {
    const out = await xml(doc([], { pages: [{ id: "a", layout: "standard", blocks: [p("x", "One")] }, { id: "b", layout: "centered", blocks: [p("y", "Two")] }] }));
    const sections = out.split("<w:sectPr").slice(1).map((s) => /<w:footerReference[^>]*r:id="([^"]+)"/.exec(s)?.[1]);
    expect(sections[1]).toBeDefined();
    expect(sections[1]).not.toBe(sections[0]);
  });
});

describe("spreadsheets with real money in them", () => {
  const theme = { primary: "#1E3A5F", accent: "#14B8A6", surface: "#E6F2F5", font: "Calibri" };
  const book = (cells: Cell[]): SheetSpec => ({ version: 1, kind: "spreadsheet", title: "T", category: "budget", blueprint: "x", currency: "USD", theme, sheets: [{ name: "S", colWidths: [10], merges: [], validations: [], conditional: [], charts: [], rows: cells.map((c) => [c]) }] });

  it("reads European numbers for what they are", () => {
    const spec = book(["1,5", "1.234,56", "1 250", "€ 12,50", "1,250", "12,5%", "3,14,15", "Room 12"].map((v) => ({ v, fmt: "currency" })));
    const fixed = checkWorkbook(spec).filter((i) => i.rule === "text-number").map((i) => applySheetFix(spec, i).sheets[0].rows[i.row][0]!.v);
    expect(fixed).toEqual([1.5, 1234.56, 1250, 12.5, 1250, 0.125]);
  });
  it("writes invoices whose printed lines add up to the printed total", () => {
    const bp = BLUEPRINTS.invoice, demo = bp.demo({ niche: "T", title: "T", currency: "USD" }) as Record<string, unknown>;
    const spec = buildSheetSpec("invoice", { ...demo, discountPercent: 5, taxPercent: 8.5, items: [{ description: "A", qty: 3, rate: 33.335 }, { description: "B", qty: 1, rate: 0.095 }] } as never, { title: "T", currency: "USD", category: "invoice", theme });
    const v = evaluateSpec(spec).values.Invoice;
    const cents = (x: unknown) => Math.round(Number(x || 0) * 100);
    const of = (label: string) => cents(v.find((r) => r[2] === label)![3]);
    expect(of("Subtotal")).toBe(v.slice(10, 22).reduce((n, r) => n + cents(r[3]), 0));
    expect(of("Total due")).toBe(of("Subtotal") + of("Discount") + of("Tax"));
    for (const r of v) if (typeof r[3] === "number" && r[2] !== "Tax %" && r[2] !== "Discount %") expect(Math.abs(r[3] * 100 - Math.round(r[3] * 100))).toBeLessThan(1e-6);
  });
  it("doesn't take a hashtag for a formula error", () => {
    const spec = book([{ v: "#SALE" }, { f: "A1" }]);
    expect(checkWorkbook(spec)).toEqual([]);
  });
});

describe("undo with a second tab", () => {
  const base = doc([p("a", "One"), p("b", "Two")]);
  const say = (s: DocSpec, id: string, text: string): DocSpec => ({ ...s, pages: [{ ...s.pages[0], blocks: s.pages[0].blocks.map((b) => (b.id === id ? p(id, text) : b)) }] });
  const texts = (s: DocSpec) => s.pages[0].blocks.map((b) => (b as { text: string }).text);

  it("takes back this tab's step and leaves the other tab's work", () => {
    const h = new EditHistory(base);
    h.edit(say(base, "a", "Mine"), { apart: true });
    h.edit(say(h.now, "a", "Mine again"), { apart: true });
    expect(h.absorb(base, say(base, "b", "Theirs"), mergeDocuments)).toEqual([]);
    expect(texts(h.now)).toEqual(["Mine again", "Theirs"]);
    h.undo(); h.undo();
    expect(texts(h.now)).toEqual(["One", "Theirs"]);
    expect(h.undo()).toBe(false);
    h.redo();
    expect(texts(h.now)).toEqual(["Mine", "Theirs"]);
  });
  it("groups typing and forgets the oldest of a hundred steps", () => {
    const h = new EditHistory(0);
    for (let i = 1; i <= 5; i++) h.edit(i, { at: 1000 + i * 100 });
    h.undo();
    expect(h.now).toBe(0);
    for (let i = 1; i <= 150; i++) h.edit(i, { at: i * 10_000 });
    expect(h.undoable).toBe(100);
  });
  it("counts bytes, not letters, for the save made while closing the tab", () => {
    expect([outlivesPage("ж".repeat(40_000)), outlivesPage("x".repeat(40_000))]).toEqual([false, true]);
  });
  it("tells a login that ran out from a change that was refused", () => {
    expect([401, 404, 400, 413, 429, 500].map(refusal)).toEqual(["signed-out", "gone", "refused", "refused", null, null]);
  });
});

describe("typing into a spreadsheet", () => {
  const typed = (fmt: Cell["fmt"], ...texts: string[]) => texts.map((t) => typedCell({ fmt, s: "input" }, t).v);
  it("reads amounts, rates and dates by the cell's format", () => {
    expect(typed("currency", "1,5", "1.250,00", "1,250.00", "$99", "-€ 4,20", "Infinity", "ten")).toEqual([1.5, 1250, 1250, 99, -4.2, "Infinity", "ten"]);
    expect(typed("percent", "20", "20%", "0.2", "8,5")).toEqual([0.2, 0.2, 0.2, 0.085]);
    expect(typed("date", "2027-05-22", "22 May 2027", "22.5.2027", "5/22/2027", "31.2.2027", "46529")).toEqual([46529, 46529, 46529, 46529, "31.2.2027", 46529]);
    expect([typedCell({ fmt: "date" }, "3/4/2027").v, typedCell({ fmt: "date" }, "3/4/2027", true).v].map((v) => isoDate(v as number))).toEqual(["2027-04-03", "2027-03-04"]);
    expect(typed(undefined, "0042", "5 KM", "1,250")).toEqual(["0042", "5 KM", 1250]);
    expect(typed("text", "007")).toEqual(["007"]);
  });
  it("shows what can be typed back", () => {
    for (const c of [{ fmt: "date", v: 46529 }, { fmt: "percent", v: 0.085 }, { fmt: "currency", v: 1250.5 }, { f: "A1*2" }, { v: null }] as Cell[]) expect(typedCell(c, cellText(c))).toEqual({ ...c, f: c.f, v: c.v });
    expect([cellText({ fmt: "date", v: 46529 }), cellText({ fmt: "percent", v: 0.07 })]).toEqual(["2027-05-22", "7%"]);
  });
});

describe("list files", () => {
  const win1250 = new Uint8Array([...Buffer.from("Name\nHana Dvo"), 0xf8, 0xe1, ...Buffer.from("kov"), 0xe1]);
  it("reads what Excel saves on an older setting", () => {
    expect(decodeList(win1250, "cs-CZ")).toEqual({ text: "Name\nHana Dvořáková", guess: "windows-1250" });
    expect(decodeList(win1250, "en-US", "windows-1250").text).toContain("Dvořáková");
    expect(decodeList(Buffer.from("Name\nŽana"), "en")).toEqual({ text: "Name\nŽana", guess: null });
    const wide = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("Name\tCity\nŽana\tБар", "utf16le")]);
    expect(parseCsv(decodeList(wide).text).rows).toEqual([["Žana", "Бар"]]);
  });
});
