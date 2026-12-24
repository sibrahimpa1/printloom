import { describe, expect, it } from "vitest";
import { BLUEPRINTS, buildSheetSpec } from "@/lib/sheet/blueprints";
import { applySheetFix, checkWorkbook, fixAllSheets } from "@/lib/sheet/check";
import { refsIn, relativeForm, shiftFormula } from "@/lib/sheet/formula";
import { evaluateSpec } from "@/lib/sheet/evaluate";
import type { Cell, SheetSpec } from "@/lib/sheet/types";

const theme = { primary: "#1E3A5F", accent: "#14B8A6", surface: "#E6F2F5", font: "Calibri" };
type Raw = string | number | null | Cell;
const sheet = (name: string, rows: Raw[][]) => ({
  name, colWidths: rows[0].map(() => 10), merges: [], validations: [], conditional: [], charts: [],
  rows: rows.map((r) => r.map((c): Cell | null => (c === null || typeof c === "object" ? c : typeof c === "string" && c.startsWith("=") ? { f: c.slice(1) } : { v: c }))),
});
const book = (...sheets: ReturnType<typeof sheet>[]): SheetSpec => ({ version: 1, kind: "spreadsheet", title: "T", category: "budget", blueprint: "x", currency: "USD", theme, sheets });

describe("formula references", () => {
  it("reads references, not text or function names", () => {
    expect(refsIn(`IF('My ''26 plan'!$B$2>0,SUM(A1:A3),"A9 Budget!C1")+LOG10(D4)`).map((r) => [r.sheet, r.text])).toEqual([["My '26 plan", "'My ''26 plan'!$B$2"], [null, "A1:A3"], [null, "D4"]]);
  });
  it("fills like Excel", () => {
    expect(shiftFormula(`B2*$C$1+Tax!B$2&"B2"`, 1, 3)).toBe(`C5*$C$1+Tax!C$2&"B2"`);
    expect(shiftFormula("A1", 0, -1)).toBe("#REF!");
    expect(relativeForm("B2*2", 2, 1)).toBe(relativeForm("B9*2", 2, 8));
  });
});

describe("workbook checks", () => {
  it.each(Object.keys(BLUEPRINTS))("finds nothing wrong with a generated %s", (id) => {
    const bp = BLUEPRINTS[id];
    const spec = buildSheetSpec(id, bp.demo({ niche: "Testing", title: bp.name, currency: "USD" }), { title: bp.name, currency: "USD", category: id, theme });
    expect(checkWorkbook(spec).map((i) => `${i.rule} ${i.title}`)).toEqual([]);
  });

  it("follows a loop across sheets and names every step", () => {
    const spec = book(sheet("Plan", [["=Totals!A1*2", 5]]), sheet("Totals", [["=SUM(B1:B2)", "=Plan!A1"], [null, 3]]));
    const issues = checkWorkbook(spec);
    expect(issues.map((i) => i.rule)).toEqual(["circular"]);
    expect(issues[0].detail).toBe("Plan!A1 → Totals!A1 → Totals!B1 → Plan!A1");
  });

  it("copes with a chain of thousands of formulas", () => {
    const rows: Raw[][] = [[1], ...Array.from({ length: 4000 }, (_, i) => [`=A${i + 1}+1`])];
    expect(() => checkWorkbook(book(sheet("Long", rows)), { values: {}, errors: [] })).not.toThrow();
  });

  it("extends a total that stops short, and leaves a correct one alone", () => {
    const spec = book(sheet("S", [["Rent"], [100], [200], [300], [400], ["=SUM(A2:A3)"]]));
    const [issue] = checkWorkbook(spec);
    expect(issue).toMatchObject({ rule: "short-range", title: "S!A6 misses A4:A5", fix: "Extend to A5" });
    const { spec: fixed } = fixAllSheets(spec);
    expect(fixed.sheets[0].rows[5][0]!.f).toBe("SUM(A2:A5)");
    expect(evaluateSpec(fixed).values.S[5][0]).toBe(1000);
    expect(checkWorkbook(fixed)).toEqual([]);
  });

  it("spots a number typed over a formula and an odd formula in a filled column", () => {
    const rows: Raw[][] = Array.from({ length: 7 }, (_, i) => [i + 1, `=A${i + 1}*2`]);
    rows[2][1] = 99;
    rows[5][1] = "=A6*3";
    const spec = book(sheet("S", rows));
    expect(checkWorkbook(spec).map((i) => [i.rule, i.title])).toEqual([["typed-over", "S!B3 is typed in"], ["odd-formula", "S!B6 differs from its neighbours"]]);
    const fixed = fixAllSheets(spec);
    expect(fixed.fixed).toBe(2);
    expect(fixed.spec.sheets[0].rows.map((r) => r[1]!.f)).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => `A${n}*2`));
  });

  it("reports the source of an error, not every cell that repeats it", () => {
    const spec = book(sheet("S", [["=1/0", "=A1+1", "=B1+1"], ["=Gone!A1", null, null]]));
    expect(checkWorkbook(spec).map((i) => [i.rule, i.col, i.row])).toEqual([["error", 0, 0], ["broken-sheet", 0, 1]]);
  });

  it("turns numbers stored as text into numbers", () => {
    const spec = book(sheet("S", [[{ v: "$1,250.50", fmt: "currency" }], [{ v: "12%", fmt: "percent" }], [{ v: "Room 12", fmt: "number" }]]));
    const issues = checkWorkbook(spec);
    expect(issues).toHaveLength(2);
    expect(issues.map((i) => applySheetFix(spec, i).sheets[0].rows[i.row][0]!.v)).toEqual([1250.5, 0.12]);
  });
});
