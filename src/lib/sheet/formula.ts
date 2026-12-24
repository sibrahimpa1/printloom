import { addr, colIndex, colName } from "./types";

/** A cell or range mentioned in a formula. `start`/`end` index into the formula text. */
export interface Ref { sheet: string | null; from: { col: number; row: number }; to: { col: number; row: number }; isRange: boolean; start: number; end: number; text: string }

const REF = /(?:(?:'((?:[^']|'')+)'|([A-Za-z_][A-Za-z0-9_.]*))!)?(\$?)([A-Z]{1,3})(\$?)(\d{1,7})(?::(\$?)([A-Z]{1,3})(\$?)(\d{1,7}))?(?![A-Za-z0-9_(])/g;

/** Same text, with everything inside "string literals" blanked out so it can't look like a reference. */
const withoutStrings = (f: string) => f.replace(/"(?:[^"]|"")*"/g, (s) => `"${" ".repeat(s.length - 2)}"`);

export function refsIn(formula: string): Ref[] {
  const out: Ref[] = [];
  const clean = withoutStrings(formula);
  for (const m of clean.matchAll(REF)) {
    const before = clean[m.index - 1];
    if (before && /[A-Za-z0-9_.$]/.test(before)) continue; // part of a longer name
    const from = { col: colIndex(m[4]), row: Number(m[6]) - 1 };
    const to = m[8] ? { col: colIndex(m[8]), row: Number(m[10]) - 1 } : from;
    out.push({
      sheet: m[1]?.replace(/''/g, "'") ?? m[2] ?? null, isRange: !!m[8], start: m.index, end: m.index + m[0].length, text: m[0],
      from: { col: Math.min(from.col, to.col), row: Math.min(from.row, to.row) }, to: { col: Math.max(from.col, to.col), row: Math.max(from.row, to.row) },
    });
  }
  return out;
}

/** Rewrite each reference's cell parts; `$` marks which halves are pinned. */
function rewrite(formula: string, one: (col: number, row: number, absCol: boolean, absRow: boolean) => string): string {
  const clean = withoutStrings(formula);
  let out = "", last = 0;
  for (const m of clean.matchAll(REF)) {
    const before = clean[m.index - 1];
    if (before && /[A-Za-z0-9_.$]/.test(before)) continue;
    const bang = m[0].lastIndexOf("!");
    const start = m.index + bang + 1;
    out += formula.slice(last, start) + one(colIndex(m[4]), Number(m[6]) - 1, !!m[3], !!m[5]) + (m[8] ? `:${one(colIndex(m[8]), Number(m[10]) - 1, !!m[7], !!m[9])}` : "");
    last = m.index + m[0].length;
  }
  return out + formula.slice(last);
}

/** What Excel does when you fill a formula: relative references move, `$` ones stay. */
export function shiftFormula(formula: string, dCol: number, dRow: number): string {
  return rewrite(formula, (c, r, ac, ar) => {
    const col = ac ? c : c + dCol, row = ar ? r : r + dRow;
    return col < 0 || row < 0 ? "#REF!" : `${ac ? "$" : ""}${colName(col)}${ar ? "$" : ""}${row + 1}`;
  });
}

/** Position-independent form: two cells filled from the same formula give the same string. */
export function relativeForm(formula: string, col: number, row: number): string {
  return rewrite(formula, (c, r, ac, ar) => `R${ar ? r : `[${r - row}]`}C${ac ? c : `[${c - col}]`}`).replace(/\s+/g, "").toUpperCase();
}

export const cellLabel = (sheet: string, col: number, row: number) => `${sheet}!${addr(col, row)}`;
