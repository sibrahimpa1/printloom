import { z } from "zod";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a #rrggbb colour");
const text = z.string().max(5_000);
/** "B2" or "B2:C10" on the same sheet. Row and column limits keep a typo from allocating a huge grid. */
export const MAX_ROWS = 5_000;
export const MAX_COLS = 200;
const rangeRef = z.string().max(40).refine((r) => {
  try {
    const { from, to } = parseRange(r);
    return !r.includes("!") && from.row <= to.row && from.col <= to.col && from.row >= 0 && to.row < MAX_ROWS && to.col < MAX_COLS;
  } catch {
    return false;
  }
}, "Bad cell range");
const sheetName = z.string().min(1).max(31).regex(/^[^\\/?*[\]:]+$/, "Sheet names can't contain \\ / ? * [ ] :").refine((n) => !n.startsWith("'") && !n.endsWith("'"), "Sheet names can't start or end with an apostrophe");

/**
 * SheetSpec — a spreadsheet product. Cells hold either a literal value (`v`) or an
 * Excel formula (`f`, without the leading "="). The same spec drives the in-browser
 * grid editor (live recalculation), the .xlsx exporter (real formulas + native
 * charts) and the Google Sheets import (Drive converts the .xlsx).
 */

export const cellStyles = ["title", "subtitle", "header", "label", "input", "calc", "total", "note", "kpi", "kpiLabel", "section"] as const;
export const cellFormats = ["text", "number", "integer", "plain", "currency", "percent", "date"] as const;

export const cellSchema = z.object({
  v: z.union([text, z.number(), z.boolean(), z.null()]).optional(),
  f: z.string().max(2_000).optional(),
  s: z.enum(cellStyles).optional(),
  fmt: z.enum(cellFormats).optional(),
});

export const validationSchema = z.object({
  ref: rangeRef, // e.g. "C2:C200"
  kind: z.enum(["list", "decimal", "whole", "date"]),
  list: z.array(z.string().max(200)).max(200).optional(), // inline options
  listRef: z.string().max(120).optional(), // e.g. "Budget!$A$12:$A$23"
  min: z.number().optional(),
  max: z.number().optional(),
  prompt: z.string().max(250).optional(),
});

export const conditionalSchema = z.object({
  ref: rangeRef,
  kind: z.enum(["dataBar", "negativeRed", "equalsGreen", "overBudget", "colorScale"]),
  value: z.string().max(200).optional(),
});

export const chartSchema = z.object({
  type: z.enum(["column", "bar", "line", "pie", "doughnut"]),
  title: z.string().max(200),
  categories: rangeRef, // range on the same sheet, e.g. "A5:A16"
  series: z.array(z.object({ name: z.string().max(200), ref: rangeRef })).max(12),
  /** Top-left cell (0-based col/row) and size in cells. */
  anchor: z.object({ col: z.number().int().min(0).max(MAX_COLS), row: z.number().int().min(0).max(MAX_ROWS), cols: z.number().int().min(1).max(100), rows: z.number().int().min(1).max(200) }),
});

export const sheetSchema = z.object({
  name: sheetName,
  colWidths: z.array(z.number().min(1).max(200)).max(MAX_COLS),
  rows: z.array(z.array(cellSchema.nullable()).max(MAX_COLS)).max(MAX_ROWS),
  merges: z.array(rangeRef).max(500),
  validations: z.array(validationSchema).max(200),
  conditional: z.array(conditionalSchema).max(200),
  charts: z.array(chartSchema).max(20),
  freeze: z.object({ rows: z.number().int(), cols: z.number().int() }).optional(),
  tabColor: hex.optional(),
});

export const sheetSpecSchema = z.object({
  version: z.literal(1),
  kind: z.literal("spreadsheet"),
  title: z.string().max(300),
  subtitle: text.optional(),
  category: z.string().max(60),
  blueprint: z.string().max(60),
  currency: z.string().regex(/^[A-Z]{3}$/),
  theme: z.object({ primary: hex, accent: hex, surface: hex, font: z.string().regex(/^[A-Za-z0-9 ]{1,60}$/) }),
  sheets: z.array(sheetSchema).min(1).max(20).refine((all) => new Set(all.map((s) => s.name.toLowerCase())).size === all.length, "Sheet names must be unique"),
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
