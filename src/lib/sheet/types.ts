import { z } from "zod";

/**
 * SheetSpec — a spreadsheet product. Cells hold either a literal value (`v`) or an
 * Excel formula (`f`, without the leading "="). The same spec drives the in-browser
 * grid editor (live recalculation), the .xlsx exporter (real formulas + native
 * charts) and the Google Sheets import (Drive converts the .xlsx).
 */

export const cellStyles = ["title", "subtitle", "header", "label", "input", "calc", "total", "note", "kpi", "kpiLabel", "section"] as const;
export const cellFormats = ["text", "number", "integer", "plain", "currency", "percent", "date"] as const;

export const cellSchema = z.object({
  v: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional(),
  f: z.string().optional(),
  s: z.enum(cellStyles).optional(),
  fmt: z.enum(cellFormats).optional(),
});

export const validationSchema = z.object({
  ref: z.string(), // e.g. "C2:C200"
  kind: z.enum(["list", "decimal", "whole", "date"]),
  list: z.array(z.string()).optional(), // inline options
  listRef: z.string().optional(), // e.g. "Budget!$A$12:$A$23"
  min: z.number().optional(),
  max: z.number().optional(),
  prompt: z.string().optional(),
});

export const conditionalSchema = z.object({
  ref: z.string(),
  kind: z.enum(["dataBar", "negativeRed", "equalsGreen", "overBudget", "colorScale"]),
  value: z.string().optional(),
});

export const chartSchema = z.object({
  type: z.enum(["column", "bar", "line", "pie", "doughnut"]),
  title: z.string(),
  categories: z.string(), // range on the same sheet, e.g. "A5:A16"
  series: z.array(z.object({ name: z.string(), ref: z.string() })),
  /** Top-left cell (0-based col/row) and size in cells. */
  anchor: z.object({ col: z.number().int(), row: z.number().int(), cols: z.number().int(), rows: z.number().int() }),
});

export const sheetSchema = z.object({
  name: z.string(),
  colWidths: z.array(z.number()),
  rows: z.array(z.array(cellSchema.nullable())),
  merges: z.array(z.string()),
  validations: z.array(validationSchema),
  conditional: z.array(conditionalSchema),
  charts: z.array(chartSchema),
  freeze: z.object({ rows: z.number().int(), cols: z.number().int() }).optional(),
  tabColor: z.string().optional(),
});

export const sheetSpecSchema = z.object({
  version: z.literal(1),
  kind: z.literal("spreadsheet"),
  title: z.string(),
  subtitle: z.string().optional(),
  category: z.string(),
  blueprint: z.string(),
  currency: z.string(),
  theme: z.object({ primary: z.string(), accent: z.string(), surface: z.string(), font: z.string() }),
  sheets: z.array(sheetSchema).min(1),
});

export type Cell = z.infer<typeof cellSchema>;
export type CellStyle = Cell["s"];
export type CellFormat = Cell["fmt"];
export type Validation = z.infer<typeof validationSchema>;
export type Conditional = z.infer<typeof conditionalSchema>;
export type Chart = z.infer<typeof chartSchema>;
export type Sheet = z.infer<typeof sheetSchema>;
export type SheetSpec = z.infer<typeof sheetSpecSchema>;

// ─── A1 helpers ──────────────────────────────────────────────────────
export function colName(c: number): string {
  let s = "";
  let n = c + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function colIndex(name: string): number {
  let n = 0;
  for (const ch of name.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** "B7" → { col: 1, row: 6 } (0-based) */
export function parseAddr(a: string): { col: number; row: number } {
  const m = /^\$?([A-Z]+)\$?(\d+)$/i.exec(a.trim());
  if (!m) throw new Error(`Bad cell address: ${a}`);
  return { col: colIndex(m[1]), row: parseInt(m[2], 10) - 1 };
}

export function addr(col: number, row: number): string {
  return `${colName(col)}${row + 1}`;
}

export function parseRange(r: string): { from: { col: number; row: number }; to: { col: number; row: number } } {
  const [a, b] = r.replace(/^.*!/, "").split(":");
  const from = parseAddr(a);
  const to = b ? parseAddr(b) : from;
  return { from, to };
}

export function quoteSheet(name: string): string {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`;
}

export function absRange(sheet: string, r: string): string {
  const { from, to } = parseRange(r);
  return `${quoteSheet(sheet)}!$${colName(from.col)}$${from.row + 1}:$${colName(to.col)}$${to.row + 1}`;
}
