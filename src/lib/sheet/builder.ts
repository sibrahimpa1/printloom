import type { Cell, Chart, Conditional, Sheet, Validation } from "./types";
import { parseAddr } from "./types";

/** Small imperative helper the blueprints use to lay out a sheet by A1 address. */
export class SheetBuilder {
  rows: (Cell | null)[][] = [];
  merges: string[] = [];
  validations: Validation[] = [];
  conditional: Conditional[] = [];
  charts: Chart[] = [];
  colWidths: number[];
  freeze?: { rows: number; cols: number };

  constructor(public name: string, colWidths: number[], public tabColor?: string) {
    this.colWidths = colWidths;
  }

  set(a: string, cell: Cell): this {
    const { col, row } = parseAddr(a);
    while (this.rows.length <= row) this.rows.push([]);
    const line = this.rows[row];
    while (line.length <= col) line.push(null);
    line[col] = cell;
    return this;
  }

  /** Write a horizontal run of cells starting at `a`. */
  row(a: string, cells: (Cell | null)[]): this {
    const { col, row } = parseAddr(a);
    cells.forEach((c, i) => {
      if (c) this.set(`${colLetter(col + i)}${row + 1}`, c);
    });
    return this;
  }

  merge(range: string): this {
    this.merges.push(range);
    return this;
  }

  build(): Sheet {
    const width = Math.max(this.colWidths.length, ...this.rows.map((r) => r.length));
    const rows = this.rows.map((r) => {
      const copy = r.slice();
      while (copy.length < width) copy.push(null);
      return copy;
    });
    return {
      name: this.name,
      colWidths: this.colWidths,
      rows,
      merges: this.merges,
      validations: this.validations,
      conditional: this.conditional,
      charts: this.charts,
      freeze: this.freeze,
      tabColor: this.tabColor,
    };
  }
}

function colLetter(c: number): string {
  let s = "";
  let n = c + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export const t = (v: string, s?: Cell["s"]): Cell => ({ v, s, fmt: "text" });
export const n = (v: number, fmt: Cell["fmt"] = "number", s: Cell["s"] = "input"): Cell => ({ v, fmt, s });
export const f = (formula: string, fmt: Cell["fmt"] = "number", s: Cell["s"] = "calc"): Cell => ({ f: formula, fmt, s });

/** Excel date serial for a calendar date (UTC). */
export function serial(y: number, m: number, d: number): number {
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000);
}
