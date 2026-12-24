import type { Cell, Sheet, SheetSpec } from "./types";
import { addr, parseRange } from "./types";
import { evaluateSpec, isErrorValue, type Evaluated } from "./evaluate";
import { cellLabel, refsIn, relativeForm, shiftFormula } from "./formula";

export type SheetRule = "circular" | "broken-sheet" | "error" | "short-range" | "typed-over" | "odd-formula" | "text-number" | "empty-chart" | "missing-list";
export interface SheetIssue {
  id: string;
  rule: SheetRule;
  severity: "error" | "warning";
  title: string;
  detail: string;
  sheet: number;
  col: number;
  row: number;
  fix?: string;
}

const cellAt = (s: Sheet | undefined, col: number, row: number): Cell | null => s?.rows[row]?.[col] ?? null;
const isNumber = (c: Cell | null) => !!c && !c.f && typeof c.v === "number";
const counts = (c: Cell | null) => isNumber(c) || !!c?.f;

export function checkWorkbook(spec: SheetSpec, evaluated: Evaluated = evaluateSpec(spec)): SheetIssue[] {
  const issues: SheetIssue[] = [];
  const index = new Map(spec.sheets.map((s, i) => [s.name.toLowerCase(), i]));
  const circular = findCycles(spec, index);
  const inCycle = new Set(circular.flatMap((c) => c.map((x) => x.key)));

  for (const cycle of circular) {
    const [first] = cycle;
    issues.push({
      id: `circular:${first.key}`, rule: "circular", severity: "error", sheet: first.sheet, col: first.col, row: first.row,
      title: cycle.length === 1 ? `${first.label} refers to itself` : `Circular reference at ${first.label}`,
      detail: [...cycle, first].map((c) => c.label).join(" → "),
    });
  }

  spec.sheets.forEach((s, si) => {
    const push = (rule: SheetRule, severity: SheetIssue["severity"], col: number, row: number, title: string, detail: string, fix?: string) =>
      issues.push({ id: `${rule}:${si}:${col}:${row}`, rule, severity, sheet: si, col, row, title, detail, fix });

    s.rows.forEach((line, row) => line.forEach((c, col) => {
      if (!c) return;
      const here = cellLabel(s.name, col, row);
      if (!c.f) {
        if (typeof c.v === "string" && c.fmt && c.fmt !== "text" && asNumber(c.v) !== null) push("text-number", "warning", col, row, `${here} is text, not a number`, `“${c.v}” is skipped by totals.`, "Convert");
        const typical = neighbourFormula(s, col, row);
        if (typical && isNumber(c) && c.s !== "input") push("typed-over", "warning", col, row, `${here} is typed in`, "The cells around it use a formula.", "Use the formula");
        return;
      }
      const missing = refsIn(c.f).find((r) => r.sheet && !index.has(r.sheet.toLowerCase()));
      if (missing) return push("broken-sheet", "error", col, row, `${here} points to a missing sheet`, `There is no sheet called “${missing.sheet}”.`);
      const value = evaluated.values[s.name]?.[row]?.[col] ?? null;
      if (isErrorValue(value) && !inCycle.has(keyOf(si, col, row)) && !readsError(spec, index, evaluated, si, c.f)) {
        push("error", "error", col, row, `${here} shows ${value}`, `=${c.f}`);
      }
      const short = shortRange(spec, index, si, col, row, c.f);
      if (short) push("short-range", "warning", col, row, `${here} misses ${short.missed}`, `${short.text} stops before the last row of numbers.`, `Extend to ${short.to}`);
      const typical = neighbourFormula(s, col, row);
      if (typical && relativeForm(c.f, col, row) !== relativeForm(typical, col, row)) push("odd-formula", "warning", col, row, `${here} differs from its neighbours`, `Expected =${typical}`, "Match them");
    }));

    s.charts.forEach((ch, i) => {
      const all = [ch.categories, ...ch.series.map((x) => x.ref)];
      const empty = all.find((ref) => !cellsOf(ref).some(({ col, row }) => { const v = evaluated.values[s.name]?.[row]?.[col]; return v !== null && v !== undefined && v !== ""; }));
      if (empty) push("empty-chart", "warning", parseRange(empty).from.col, parseRange(empty).from.row, `Chart ${i + 1} has no data`, `${ch.title}: ${empty} is empty.`);
    });
    s.validations.forEach((v) => {
      const target = v.listRef?.includes("!") ? v.listRef.slice(0, v.listRef.lastIndexOf("!")).replace(/^'|'$/g, "").replace(/''/g, "'") : null;
      if (target && !index.has(target.toLowerCase())) push("missing-list", "error", parseRange(v.ref).from.col, parseRange(v.ref).from.row, "A drop-down has no list", `There is no sheet called “${target}”.`);
    });
  });
  return issues.sort((a, b) => Number(b.severity === "error") - Number(a.severity === "error"));
}

export function applySheetFix(spec: SheetSpec, issue: SheetIssue): SheetSpec {
  const s = spec.sheets[issue.sheet];
  const c = cellAt(s, issue.col, issue.row);
  if (!issue.fix || !c) return spec;
  const put = (next: Cell): SheetSpec => ({
    ...spec,
    sheets: spec.sheets.map((x, i) => (i !== issue.sheet ? x : { ...x, rows: x.rows.map((r, ri) => (ri !== issue.row ? r : r.map((cell, ci) => (ci === issue.col ? next : cell)))) })),
  });
  switch (issue.rule) {
    case "text-number": return put({ ...c, v: asNumber(String(c.v)) });
    case "typed-over": case "odd-formula": {
      const f = neighbourFormula(s, issue.col, issue.row);
      return f ? put({ ...c, v: undefined, f }) : spec;
    }
    case "short-range": {
      const index = new Map(spec.sheets.map((x, i) => [x.name.toLowerCase(), i]));
      const short = c.f && shortRange(spec, index, issue.sheet, issue.col, issue.row, c.f);
      return short && c.f ? put({ ...c, f: c.f.slice(0, short.start) + short.next + c.f.slice(short.end) }) : spec;
    }
    default: return spec;
  }
}

export function fixAllSheets(spec: SheetSpec): { spec: SheetSpec; fixed: number } {
  let current = spec, fixed = 0;
  for (let round = 0; round < 200; round++) {
    const next = checkWorkbook(current).find((i) => i.fix);
    const after = next && applySheetFix(current, next);
    if (!after || after === current) break;
    current = after;
    fixed++;
  }
  return { spec: current, fixed };
}

// ── rules ────────────────────────────────────────────────────────────
function asNumber(s: string): number | null {
  const t = s.trim();
  if (!/^[-+]?[$€£]?\s?\d[\d,]*(\.\d+)?\s?%?$/.test(t)) return null;
  const n = Number(t.replace(/[,$€£%\s]/g, ""));
  return Number.isFinite(n) ? (t.endsWith("%") ? n / 100 : n) : null;
}

/**
 * The formula this cell would have if it followed its column (or its row): two
 * neighbours on each side, or three on one, that are all fills of one formula.
 */
function neighbourFormula(s: Sheet, col: number, row: number): string | null {
  // A total row often mixes sums with an average, so only its column counts as a pattern.
  const directions = cellAt(s, col, row)?.s === "total" ? [[0, 1]] : [[0, 1], [1, 0]];
  for (const [dc, dr] of directions) {
    const at = (n: number) => { const c = cellAt(s, col + dc * n, row + dr * n); return c?.f ? { f: c.f, form: relativeForm(c.f, col + dc * n, row + dr * n), n } : null; };
    for (const group of [[-2, -1, 1, 2], [-1, 1, 2], [-2, -1, 1]]) {
      const cells = group.map(at);
      if (cells.every((x) => x && x.form === cells[0]!.form)) {
        const from = cells.find((x) => Math.abs(x!.n) === 1)!;
        return shiftFormula(from.f, -dc * from.n, -dr * from.n);
      }
    }
  }
  return null;
}

/** A single-column range whose numbers carry on right below its last row, without the formula itself being one of them. */
function shortRange(spec: SheetSpec, index: Map<string, number>, si: number, col: number, row: number, f: string) {
  if (!/\b(SUM|AVERAGE|MIN|MAX|COUNT|COUNTA|SUMIFS?|COUNTIFS?|AVERAGEIF)\s*\(/i.test(f)) return null;
  for (const r of refsIn(f)) {
    if (!r.isRange || r.from.col !== r.to.col || r.to.row - r.from.row < 1) continue;
    const target = r.sheet ? index.get(r.sheet.toLowerCase()) : si;
    const s = target === undefined ? undefined : spec.sheets[target];
    const c = r.from.col;
    if (!s || !counts(cellAt(s, c, r.to.row))) continue;
    const last = cellAt(s, c, r.to.row);
    let end = r.to.row;
    for (;;) {
      const next = cellAt(s, c, end + 1);
      // A total under the numbers is not one more number.
      if (!counts(next) || next!.s === "total" || next!.s === "header" || (target === si && c === col && end + 1 === row)) break;
      if (!!next!.f !== !!last!.f || (next!.f && refsIn(next!.f).some((x) => x.isRange && x.from.col === c && x.to.row >= r.from.row && x.from.row <= end))) break;
      end++;
    }
    if (end === r.to.row) continue;
    const to = addr(c, end);
    const pinned = /\$\d+$/.test(r.text) ? `${/\$[A-Z]+\$?\d+$/.test(r.text) ? "$" : ""}${to.replace(/\d+$/, "")}$${end + 1}` : `${/\$[A-Z]+\d+$/.test(r.text) ? "$" : ""}${to}`;
    const next = r.text.slice(0, r.text.lastIndexOf(":") + 1) + pinned;
    return { start: r.start, end: r.end, next, text: r.text, to, missed: end - r.to.row === 1 ? to : `${addr(c, r.to.row + 1)}:${to}` };
  }
  return null;
}

/** True when a formula only passes on an error from a cell it reads: the source is reported instead. */
function readsError(spec: SheetSpec, index: Map<string, number>, ev: Evaluated, si: number, f: string): boolean {
  return refsIn(f).some((r) => {
    const s = spec.sheets[r.sheet ? index.get(r.sheet.toLowerCase()) ?? -1 : si];
    if (!s) return false;
    for (let row = r.from.row; row <= Math.min(r.to.row, s.rows.length - 1); row++) for (let col = r.from.col; col <= Math.min(r.to.col, 200); col++) if (isErrorValue(ev.values[s.name]?.[row]?.[col] ?? null)) return true;
    return false;
  });
}

interface Node { key: string; sheet: number; col: number; row: number; label: string }
const keyOf = (sheet: number, col: number, row: number) => `${sheet}:${col}:${row}`;

/** Every loop of formulas, as the path a reader can follow. Iterative depth-first search, so long chains can't overflow the stack. */
function findCycles(spec: SheetSpec, index: Map<string, number>): Node[][] {
  const nodes = new Map<string, Node & { f: string }>();
  // Formula rows per column, so a whole-column range only visits cells that hold formulas.
  const byColumn = new Map<string, number[]>();
  spec.sheets.forEach((s, si) => s.rows.forEach((line, row) => line.forEach((c, col) => {
    if (!c?.f) return;
    nodes.set(keyOf(si, col, row), { key: keyOf(si, col, row), sheet: si, col, row, f: c.f, label: cellLabel(s.name, col, row) });
    const k = `${si}:${col}`;
    byColumn.set(k, [...(byColumn.get(k) ?? []), row]);
  })));
  const next = (n: Node & { f: string }): string[] => refsIn(n.f).flatMap((r) => {
    const si = r.sheet ? index.get(r.sheet.toLowerCase()) : n.sheet;
    if (si === undefined) return [];
    const out: string[] = [];
    for (let col = r.from.col; col <= Math.min(r.to.col, 200); col++) for (const row of byColumn.get(`${si}:${col}`) ?? []) if (row >= r.from.row && row <= r.to.row) out.push(keyOf(si, col, row));
    return out;
  });
  const state = new Map<string, 1 | 2>();
  const cycles: Node[][] = [];
  for (const start of nodes.keys()) {
    if (state.has(start)) continue;
    const path: { key: string; todo: string[] }[] = [{ key: start, todo: next(nodes.get(start)!) }];
    state.set(start, 1);
    while (path.length) {
      const top = path.at(-1)!;
      const to = top.todo.pop();
      if (to === undefined) { state.set(top.key, 2); path.pop(); continue; }
      if (state.get(to) === 1) {
        const loop = path.slice(path.findIndex((p) => p.key === to)).map((p) => nodes.get(p.key)!);
        cycles.push(loop.map(({ key, sheet, col, row, label }) => ({ key, sheet, col, row, label })));
      } else if (!state.has(to)) {
        state.set(to, 1);
        path.push({ key: to, todo: next(nodes.get(to)!) });
      }
    }
  }
  return cycles;
}

function cellsOf(ref: string): { col: number; row: number }[] {
  const { from, to } = parseRange(ref);
  const out = [];
  for (let row = from.row; row <= to.row; row++) for (let col = from.col; col <= to.col; col++) out.push({ col, row });
  return out;
}
