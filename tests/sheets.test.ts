import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { BLUEPRINTS, buildSheetSpec } from "@/lib/sheet/blueprints";
import { evaluateSpec, isErrorValue } from "@/lib/sheet/evaluate";
import { buildXlsx } from "@/lib/sheet/xlsx";
import { sheetSpecSchema, type SheetSpec } from "@/lib/sheet/types";
import type { BudgetContent } from "@/lib/sheet/blueprints/budget";
import type { DashboardContent } from "@/lib/sheet/blueprints/dashboard";

const theme = { primary: "#1E3A5F", accent: "#14B8A6", surface: "#E6F2F5", font: "Calibri" };
const build = (id: string, content?: unknown) => {
  const bp = BLUEPRINTS[id];
  const c = content ?? bp.demo({ niche: "Testing", title: bp.name, currency: "USD" });
  return { spec: buildSheetSpec(id, c, { title: bp.name, currency: "USD", category: id, theme }), content: c };
};
const cell = (spec: SheetSpec, sheet: string, a1: string) => {
  const m = /^([A-Z]+)(\d+)$/.exec(a1)!;
  const col = m[1].split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  return evaluateSpec(spec).values[sheet][Number(m[2]) - 1][col];
};

describe.each(Object.keys(BLUEPRINTS))("blueprint %s", (id) => {
  const { spec } = build(id);

  it("produces a valid SheetSpec with multiple features", () => {
    expect(() => sheetSpecSchema.parse(spec)).not.toThrow();
    const all = spec.sheets.flatMap((s) => s.rows.flat()).filter(Boolean);
    expect(all.some((c) => c!.f)).toBe(true);
    expect(spec.sheets.some((s) => s.validations.length)).toBe(true);
    expect(spec.sheets.some((s) => s.charts.length)).toBe(true);
  });

  it("evaluates every formula without errors", () => {
    const ev = evaluateSpec(spec);
    expect(ev.errors).toEqual([]);
    const bad = Object.values(ev.values).flat(2).filter((v) => isErrorValue(v));
    expect(bad).toEqual([]);
  });

  it("exports a real .xlsx with formulas, validation, cached results and native charts", async () => {
    const buf = await buildXlsx(spec);
    const zip = await JSZip.loadAsync(buf);
    const chartCount = spec.sheets.reduce((n, s) => n + s.charts.length, 0);
    const charts = Object.keys(zip.files).filter((f) => /^xl\/charts\/chart\d+\.xml$/.test(f));
    expect(charts).toHaveLength(chartCount);
    const ct = await zip.file("[Content_Types].xml")!.async("string");
    expect(ct).toContain("drawingml.chart+xml");
    const sheet1 = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
    expect(sheet1).toMatch(/<f>[^<]+<\/f><v>/); // formula with a cached value
    const allSheets = await Promise.all(spec.sheets.map((_, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`)!.async("string")));
    expect(allSheets.join("")).toContain("<dataValidation");
    for (const [i, s] of spec.sheets.entries()) {
      if (s.charts.length) expect(allSheets[i]).toMatch(/<drawing r:id="[^"]+"\/>/);
    }
  });
});

describe("blueprint math", () => {
  it("budget: actuals are the SUMIF of transactions per category", () => {
    const { spec, content } = build("budget");
    const c = content as BudgetContent;
    const housing = c.transactions.filter((t) => t.category === c.categories[0].name).reduce((s, t) => s + t.amount, 0);
    const firstExpenseRow = 9 + c.income.length + 4; // see layout in budget.ts
    expect(cell(spec, "Budget", `A${firstExpenseRow}`)).toBe(c.categories[0].name);
    expect(cell(spec, "Budget", `C${firstExpenseRow}`)).toBeCloseTo(housing, 2);
    expect(cell(spec, "Budget", "A5")).toBeCloseTo(c.income.reduce((s, i) => s + i.amount, 0), 2);
  });

  it("budget: changing an input recalculates dependants", () => {
    const { spec } = build("budget");
    const row = spec.sheets[0].rows[8];
    row[1] = { ...row[1]!, v: 10000 };
    expect(cell(spec, "Budget", "A5")).toBeGreaterThan(10000);
  });

  it("dashboard: revenue equals units × price from the product list", () => {
    const { spec, content } = build("dashboard");
    const c = content as DashboardContent;
    const price = Object.fromEntries(c.products.map((p) => [p.name, p.price]));
    const expected = c.sales.reduce((s, x) => s + x.units * price[x.product], 0);
    expect(cell(spec, "Dashboard", "A5")).toBeCloseTo(expected, 2);
    expect(cell(spec, "Dashboard", "C5")).toBe(c.sales.length);
    const monthly = Array.from({ length: 12 }, (_, i) => cell(spec, "Dashboard", `B${8 + i}`) as number);
    expect(monthly.reduce((a, b) => a + b, 0)).toBeCloseTo(expected, 2);
  });

  it("debt: payoff schedule reaches zero and minimum payments cover interest", () => {
    const { spec } = build("debt");
    const months = cell(spec, "Payoff Plan", "H2");
    expect(typeof months).toBe("number");
    expect(months as number).toBeGreaterThan(12);
    expect(cell(spec, "Payoff Plan", "H3") as number).toBeGreaterThan(0);
  });

  it("habits: completion counts ticks per habit", () => {
    const { spec } = build("habits");
    const ticks = spec.sheets[0].rows[5].slice(1, 32).filter((c) => c?.v === "✓").length;
    expect(cell(spec, "Tracker", "AG6")).toBe(ticks);
  });

  it("invoice: total = subtotal − discount + tax", () => {
    const { spec } = build("invoice");
    const sub = cell(spec, "Invoice", "D24") as number;
    const disc = cell(spec, "Invoice", "D26") as number;
    const tax = cell(spec, "Invoice", "D28") as number;
    expect(cell(spec, "Invoice", "D29")).toBeCloseTo(sub + disc + tax, 6);
    expect(sub).toBeCloseTo(2 * 120 + 450 + 6 * 25 + 3 * 60, 6);
  });
});

describe("formula engine", () => {
  const one = (rows: SheetSpec["sheets"][number]["rows"]) => evaluateSpec({ version: 1, kind: "spreadsheet", title: "t", category: "x", blueprint: "x", currency: "USD", theme, sheets: [{ name: "S", colWidths: [10], rows, merges: [], validations: [], conditional: [], charts: [] }] }).values.S;

  it("treats blank cells as empty strings in comparisons (Excel semantics)", () => {
    expect(one([[null, { f: 'IF(A1="","blank","x")' }]])[0][1]).toBe("blank");
  });
  it("resolves INDEX/MATCH across sheets", () => {
    const spec = { version: 1 as const, kind: "spreadsheet" as const, title: "t", category: "x", blueprint: "x", currency: "USD", theme, sheets: [
      { name: "P", colWidths: [10, 10], rows: [[{ v: "a" }, { v: 10 }], [{ v: "b" }, { v: 20 }]], merges: [], validations: [], conditional: [], charts: [] },
      { name: "S", colWidths: [10, 10], rows: [[{ v: "b" }, { f: "INDEX(P!$B$1:$B$2,MATCH(A1,P!$A$1:$A$2,0))" }]], merges: [], validations: [], conditional: [], charts: [] },
    ] };
    expect(evaluateSpec(spec).values.S[0][1]).toBe(20);
  });
  it("lets IFERROR catch function errors", () => {
    expect(one([[{ f: 'IFERROR(MATCH("zzz",A2:A3,0),-1)' }]])[0][0]).toBe(-1);
  });
  it("detects circular references instead of hanging", () => {
    const r = one([[{ f: "B1+1" }, { f: "A1+1" }]]);
    expect(isErrorValue(r[0][0])).toBe(true);
  });
});
