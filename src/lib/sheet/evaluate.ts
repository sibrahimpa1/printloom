import FormulaParser from "fast-formula-parser";

// CommonJS package: FormulaError hangs off the default export.
const FormulaError = (FormulaParser as unknown as { FormulaError: new (msg: string) => Error }).FormulaError;
import * as formulajs from "@formulajs/formulajs";
import operators from "fast-formula-parser/formulas/operators";

// Excel semantics: a blank cell equals "" when compared with text and 0 with numbers.
// fast-formula-parser always coerces blanks to 0, so `A1=""` was FALSE for an empty A1.
type CompareOp = (v1: unknown, op: string, v2: unknown, a1: boolean, a2: boolean) => boolean;
const infix = (operators as unknown as { Infix: { compareOp: CompareOp & { __pl?: boolean } } }).Infix;
if (!infix.compareOp.__pl) {
  const original = infix.compareOp;
  const patched: CompareOp & { __pl?: boolean } = (v1, op, v2, a1, a2) => {
    if (v1 == null && !a1 && typeof v2 === "string") v1 = "";
    if (v2 == null && !a2 && typeof v1 === "string") v2 = "";
    return original(v1, op, v2, a1, a2);
  };
  patched.__pl = true;
  infix.compareOp = patched;
}
import type { SheetSpec } from "./types";

/**
 * Formula engine used for the editor's live recalculation, for the cached
 * results written into the .xlsx, and by the tests that prove the generated
 * formulas compute what we expect. Parsing + reference resolution comes from
 * fast-formula-parser (MIT); functions it lacks are filled in from formula.js (MIT).
 */

export type CellValue = string | number | boolean | null;
export interface Evaluated {
  values: Record<string, CellValue[][]>;
  errors: { sheet: string; cell: string; error: string }[];
}

type Arg = { value: unknown; isRangeRef?: boolean; isCellRef?: boolean };
const unwrap = (a: Arg) => a.value;

// formula.js implementations for functions fast-formula-parser does not ship.
const EXTRA = ["MIN", "MAX", "COUNTA", "SUMIFS", "COUNTIFS", "AVERAGEIF", "PMT", "NPER", "FV", "EOMONTH", "MATCH", "ROUNDUP", "ROUNDDOWN", "DATEDIF", "MINIFS", "MAXIFS"] as const;

function excelSerialToDate(n: number): Date {
  return new Date(Date.UTC(1899, 11, 30) + n * 86400000);
}
function dateToSerial(d: Date): number {
  return Math.round((d.getTime() - Date.UTC(1899, 11, 30)) / 86400000);
}

function makeFunctions() {
  const fns: Record<string, (...args: Arg[]) => unknown> = {};
  for (const name of EXTRA) {
    const impl = (formulajs as unknown as Record<string, (...a: unknown[]) => unknown>)[name];
    if (!impl) continue;
    fns[name] = (...args: Arg[]) => {
      const raw = args.map(unwrap).map((v) => (Array.isArray(v) ? v.map((r) => (Array.isArray(r) ? r.map((x) => (x === null ? undefined : x)) : r)) : v));
      // Date functions in formula.js speak JS Dates; our cells speak Excel serials.
      if (name === "EOMONTH") {
        const r = impl(excelSerialToDate(Number(raw[0])), Number(raw[1]));
        return r instanceof Date ? dateToSerial(r) : r;
      }
      if (name === "DATEDIF") {
        return impl(excelSerialToDate(Number(raw[0])), excelSerialToDate(Number(raw[1])), raw[2]);
      }
      try {
        const r = impl(...raw);
        // Return (not throw) spreadsheet errors so IFERROR/IF can handle them.
        if (r instanceof Error) return new FormulaError(r.message.startsWith("#") ? r.message : "#VALUE!");
        return r;
      } catch (e) {
        return new FormulaError((e as Error).message?.startsWith("#") ? (e as Error).message : "#VALUE!");
      }
    };
  }
  // The bundled INDEX resolves cross-sheet ranges against the current sheet; use the values instead.
  fns.INDEX = (...raw: unknown[]) => {
    // INDEX receives the parser as context plus *unresolved* references.
    const ctx = raw[0] as { utils: { extractRefValue: (a: unknown) => { val: unknown } } };
    const val = (a: unknown) => (a == null ? undefined : ctx.utils.extractRefValue(a).val);
    const a = val(raw[1]);
    const grid = Array.isArray(a) ? (Array.isArray(a[0]) ? (a as unknown[][]) : (a as unknown[]).map((v) => [v])) : [[a]];
    let r = Number(val(raw[2]) ?? 1);
    let c = Number(val(raw[3]) ?? 1);
    if (grid.length === 1 && grid[0].length > 1 && raw[3] == null) { c = r; r = 1; }
    const v = grid[r - 1]?.[c - 1];
    return v === undefined ? new FormulaError("#REF!") : v ?? 0;
  };
  fns.TODAY = () => dateToSerial(new Date(new Date().toDateString() + " UTC"));
  return fns;
}

export function evaluateSpec(spec: SheetSpec): Evaluated {
  const byName = new Map(spec.sheets.map((s) => [s.name.toLowerCase(), s]));
  const values: Record<string, CellValue[][]> = {};
  const state = new Map<string, "pending" | "done">();
  const cache = new Map<string, CellValue>();
  const errors: Evaluated["errors"] = [];

  // A few hundred bytes of nested whole-sheet ranges could otherwise keep a server thread busy for minutes.
  let budget = 1_000_000;
  const spend = (n: number) => {
    budget -= n;
    if (budget < 0) throw new Error("#LIMIT");
  };

  const key = (sheet: string, row: number, col: number) => `${sheet.toLowerCase()}!${row}:${col}`;

  // fast-formula-parser is not re-entrant, and evaluating a cell recursively
  // evaluates its references — so keep one parser per recursion depth.
  const functions = makeFunctions();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pool: any[] = [];
  let depth = 0;
  const parserAt = (d: number) => (pool[d] ??= makeParser());
  const makeParser = () => new FormulaParser({
    functions,
    onCell: ({ sheet, row, col }: { sheet: string; row: number; col: number }) => get(sheet, row - 1, col - 1),
    onRange: (ref: { sheet: string; from: { row: number; col: number }; to: { row: number; col: number } }) => {
      const s = byName.get(ref.sheet.toLowerCase());
      const maxRow = Math.min(ref.to.row, s ? s.rows.length : 0);
      spend(Math.max(0, maxRow - ref.from.row + 1) * Math.max(0, Math.min(ref.to.col, 200) - ref.from.col + 1));
      const out: CellValue[][] = [];
      for (let r = ref.from.row; r <= maxRow; r++) {
        const line: CellValue[] = [];
        const maxCol = Math.min(ref.to.col, 200);
        for (let c = ref.from.col; c <= maxCol; c++) line.push(get(ref.sheet, r - 1, c - 1));
        out.push(line);
      }
      return out;
    },
  });

  function get(sheetName: string, row: number, col: number): CellValue {
    const s = byName.get(sheetName.toLowerCase());
    if (!s) return null;
    const cell = s.rows[row]?.[col];
    if (!cell) return null;
    if (!cell.f) return cell.v ?? null;
    const k = key(sheetName, row, col);
    if (state.get(k) === "done") return cache.get(k) ?? null;
    if (state.get(k) === "pending") throw new Error("#CIRCULAR");
    state.set(k, "pending");
    let result: CellValue;
    try {
      depth++;
      if (depth > 200) throw new Error("#DEPTH");
      const r = parserAt(depth).parse(cell.f, { sheet: s.name, row: row + 1, col: col + 1 });
      result = normalize(r);
    } catch (e) {
      result = "#ERROR";
      errors.push({ sheet: s.name, cell: `${row}:${col}`, error: (e as Error).message });
    } finally {
      depth--;
    }
    state.set(k, "done");
    cache.set(k, result);
    return result;
  }

  for (const s of spec.sheets) {
    values[s.name] = s.rows.map((line, r) => line.map((_, c) => get(s.name, r, c)));
  }
  return { values, errors };
}

function normalize(r: unknown): CellValue {
  if (r === undefined || r === null) return 0;
  if (typeof r === "object") {
    // FormulaError instances and arrays
    if (Array.isArray(r)) return normalize(r[0]?.[0] ?? r[0]);
    const s = String((r as { _error?: string })._error ?? r);
    return s.startsWith("#") ? s : "#VALUE!";
  }
  if (typeof r === "number" && !Number.isFinite(r)) return "#NUM!";
  return r as CellValue;
}

export function isErrorValue(v: CellValue): boolean {
  return typeof v === "string" && /^#(NULL!|DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A|ERROR|CIRCULAR|DEPTH|LIMIT)/.test(v);
}

export { excelSerialToDate, dateToSerial };
