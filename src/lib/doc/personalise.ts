import type { DocSpec } from "./types";
import { fillDocument, variableName, variablesUsed } from "./text";
import { neededScale, overflowing, type PageBox } from "./measure";

export const MAX_ROWS = 500;
const MAX_COLUMNS = 40;
const MAX_CELL = 300;

export interface Table { headers: string[]; rows: string[][] }
export class CsvError extends Error {}

/** CSV as spreadsheets really export it: quotes, line breaks inside quotes, commas, semicolons or tabs, a byte order mark. */
export function parseCsv(input: string): Table {
  const text = input.replace(/^\uFEFF/, "");
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const endCell = () => { row.push(cell.trim()); cell = ""; };
  const endRow = () => { endCell(); if (row.some((c) => c !== "")) rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell.trim() === "") { quoted = true; cell = ""; }
    else if (c === delimiter) endCell();
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; endRow(); }
    else cell += c;
  }
  if (quoted) throw new CsvError(`Row ${rows.length + 1} has a quote that never closes.`);
  endRow();
  if (rows.length < 2) throw new CsvError("Add a heading row and at least one customer.");
  const [headers, ...body] = rows;
  if (headers.length > MAX_COLUMNS) throw new CsvError(`Use ${MAX_COLUMNS} columns or fewer.`);
  if (body.length > MAX_ROWS) throw new CsvError(`This list has ${body.length} rows. The limit is ${MAX_ROWS}.`);
  return { headers, rows: body.map((r) => headers.map((_, i) => (r[i] ?? "").slice(0, MAX_CELL))) };
}

function detectDelimiter(text: string): string {
  // Only the heading row, and only outside quotes.
  let quoted = false;
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0 };
  for (const c of text) {
    if (c === '"') quoted = !quoted;
    else if (!quoted && c === "\n") break;
    else if (!quoted && c in counts) counts[c]++;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
}

/** Variable name → column index. Exact names first, then a column that contains the name, or the other way round. */
export function matchColumns(variables: string[], headers: string[]): Record<string, number> {
  const names = headers.map(variableName);
  const taken = new Set<number>();
  const out: Record<string, number> = {};
  const assign = (test: (variable: string, header: string) => boolean) => {
    for (const v of variables) {
      if (v in out) continue;
      const i = names.findIndex((h, at) => h !== "" && !taken.has(at) && test(v, h));
      if (i >= 0) { out[v] = i; taken.add(i); }
    }
  };
  assign((v, h) => v === h);
  assign((v, h) => v.length > 2 && h.length > 2 && (h.includes(v) || v.includes(h)));
  return out;
}

export function rowValues(table: Table, mapping: Record<string, number>, row: number): Record<string, string> {
  return Object.fromEntries(Object.entries(mapping).filter(([, c]) => c >= 0 && c < table.headers.length).map(([v, c]) => [v, table.rows[row][c]]));
}

export interface Fitted { spec: DocSpec; status: "ok" | "shrunk" | "problem"; note: string | null }

/**
 * One customer's copy: fill the variables, then shrink only the pages where a long
 * value no longer fits. Browser preview and the PDF worker both go through here.
 */
export async function personalise(spec: DocSpec, values: Record<string, string>, measure: (s: DocSpec) => PageBox[] | Promise<PageBox[]>): Promise<Fitted> {
  const missing = variablesUsed(spec).filter((v) => !values[v]?.trim());
  let filled = fillDocument(spec, values);
  let smallest = 1;
  for (let pass = 0; pass < 4; pass++) {
    const over = (await measure(filled)).filter((p) => overflowing(p).length);
    if (!over.length) break;
    let changed = false;
    filled = {
      ...filled,
      pages: filled.pages.map((p) => {
        const box = over.find((o) => o.id === p.id);
        if (!box) return p;
        const before = p.fit ?? 1;
        const fit = Math.max(0.6, Math.floor(Math.min(neededScale(box) * before * 0.99, before - 0.02) * 100) / 100);
        if (fit === before) return p;
        changed = true;
        smallest = Math.min(smallest, fit);
        return { ...p, fit };
      }),
    };
    if (!changed) return { spec: filled, status: "problem", note: "Too long to fit" };
  }
  if (missing.length) return { spec: filled, status: "problem", note: `No ${missing[0].replace(/_/g, " ")}` };
  if (smallest < 1) {
    const still = (await measure(filled)).some((p) => overflowing(p).length);
    return still ? { spec: filled, status: "problem", note: "Too long to fit" } : { spec: filled, status: "shrunk", note: `Shrunk to ${Math.round(smallest * 100)}%` };
  }
  return { spec: filled, status: "ok", note: null };
}

/** File name for one row: "{{first_name}} invitation" → "maya-invitation". Unique within the batch. */
export function fileNames(pattern: string, rows: Record<string, string>[]): string[] {
  const used = new Map<string, number>();
  return rows.map((values, i) => {
    const filled = pattern.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, raw: string) => values[variableName(raw)] ?? "");
    const base = filled.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || `copy-${i + 1}`;
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    if (n === 1) return base;
    let name = `${base}-${n}`;
    while (used.has(name)) name += "-x";
    used.set(name, 1);
    return name;
  });
}
