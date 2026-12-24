import type { Cell, SheetSpec } from "./types";
import { addr } from "./types";
import { same, type Merge } from "../doc/diff";

export interface CellDiff { sheet: string; col: number; row: number; address: string; before: string; after: string }
export interface SheetDiff { cells: CellDiff[]; notes: string[]; count: number }

const show = (c: Cell | null | undefined) => (c?.f ? `=${c.f}` : c?.v === null || c?.v === undefined ? "" : String(c.v));

export function diffSheets(a: SheetSpec, b: SheetSpec): SheetDiff {
  const cells: CellDiff[] = [], notes: string[] = [];
  const before = new Map(a.sheets.map((s) => [s.name, s]));
  for (const s of a.sheets) if (!b.sheets.some((x) => x.name === s.name)) notes.push(`Sheet removed: ${s.name}`);
  for (const s of b.sheets) {
    const old = before.get(s.name);
    if (!old) { notes.push(`Sheet added: ${s.name}`); continue; }
    for (let row = 0; row < Math.max(s.rows.length, old.rows.length); row++) {
      for (let col = 0; col < Math.max(s.rows[row]?.length ?? 0, old.rows[row]?.length ?? 0); col++) {
        const x = show(old.rows[row]?.[col]), y = show(s.rows[row]?.[col]);
        if (x !== y) cells.push({ sheet: s.name, col, row, address: addr(col, row), before: x, after: y });
      }
    }
    if (!same(old.charts, s.charts)) notes.push(`Charts changed: ${s.name}`);
  }
  if (a.title !== b.title) notes.push(`Title: ${a.title} → ${b.title}`);
  if (a.currency !== b.currency) notes.push(`Currency: ${a.currency} → ${b.currency}`);
  if (!same(a.theme, b.theme)) notes.push("Colours changed");
  return { cells, notes, count: cells.length + notes.length };
}

/** Three-way merge, cell by cell. Where both sides changed one cell, `mine` wins and is listed. */
export function mergeSheets(base: SheetSpec, mine: SheetSpec, theirs: SheetSpec): Merge<SheetSpec> {
  const conflicts: string[] = [];
  const pick = <T,>(b: T, m: T, t: T, label: string): T => {
    if (same(m, b)) return t;
    if (!same(t, b) && !same(m, t)) conflicts.push(label);
    return m;
  };
  const sheets = mine.sheets.map((m) => {
    const b = base.sheets.find((s) => s.name === m.name), t = theirs.sheets.find((s) => s.name === m.name);
    if (!b || !t) return m;
    const rows = Array.from({ length: Math.max(m.rows.length, t.rows.length) }, (_, r) =>
      Array.from({ length: Math.max(m.rows[r]?.length ?? 0, t.rows[r]?.length ?? 0) }, (_, c) => pick(b.rows[r]?.[c] ?? null, m.rows[r]?.[c] ?? null, t.rows[r]?.[c] ?? null, `${m.name}!${addr(c, r)}`)));
    return { ...m, rows };
  });
  return {
    spec: { ...mine, sheets, title: pick(base.title, mine.title, theirs.title, "Title"), currency: pick(base.currency, mine.currency, theirs.currency, "Currency"), theme: pick(base.theme, mine.theme, theirs.theme, "Colours") },
    conflicts,
  };
}
