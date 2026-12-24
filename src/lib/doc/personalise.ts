import type { DocSpec } from "./types";
import { fillDocument, variableName, variablesUsed } from "./text";
import { slugName } from "../names";
import { neededScale, overflowing, type PageBox } from "./measure";

export const MAX_ROWS = 500;
const MAX_COLUMNS = 40;
const MAX_CELL = 300;

export interface Table { headers: string[]; rows: string[][] }
export class CsvError extends Error {}

/** CSV as spreadsheets really export it: quotes, line breaks inside quotes, commas, semicolons or tabs, a byte order mark. */
export function parseCsv(input: string): Table {
  let text = input.replace(/^\uFEFF/, "");
  // Excel may name its separator on a line of its own.
  const said = /^sep=(.)\r?\n/i.exec(text);
  if (said) text = text.slice(said[0].length);
  const delimiter = said?.[1] ?? detectDelimiter(text);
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
  // Cutting a value would print half of it on somebody's copy.
  body.forEach((r, at) => headers.forEach((h, i) => { if ((r[i] ?? "").length > MAX_CELL) throw new CsvError(`Row ${at + 2}: ${h ? `“${h}”` : `column ${i + 1}`} is longer than ${MAX_CELL} characters.`); }));
  return { headers, rows: body.map((r) => headers.map((_, i) => r[i] ?? "")) };
}

/** Excel saves plain "CSV" in the alphabet of the computer it runs on, not in Unicode. */
export const OLD_ENCODINGS = [["windows-1252", "Western European"], ["windows-1250", "Central European"], ["windows-1251", "Cyrillic"], ["windows-1253", "Greek"], ["windows-1254", "Turkish"]] as const;
export type OldEncoding = (typeof OLD_ENCODINGS)[number][0];
const LANGUAGES: [RegExp, OldEncoding][] = [[/^(bs|hr|sr-latn|sl|cs|sk|pl|hu|ro|sq)\b/i, "windows-1250"], [/^(ru|uk|bg|mk|sr|be)\b/i, "windows-1251"], [/^el\b/i, "windows-1253"], [/^(tr|az)\b/i, "windows-1254"]];

/** The text of a list file. `guess` is set when the file didn't say how it is written, so a person can correct it. */
export function decodeList(data: Uint8Array, language = "en", as?: OldEncoding): { text: string; guess: OldEncoding | null } {
  const mark = (data[0] << 8) | data[1];
  if (mark === 0xfffe || mark === 0xfeff) return { text: new TextDecoder(mark === 0xfffe ? "utf-16le" : "utf-16be").decode(data), guess: null };
  try { if (!as) return { text: new TextDecoder("utf-8", { fatal: true }).decode(data), guess: null }; } catch { /* not Unicode */ }
  const guess = as ?? LANGUAGES.find(([l]) => l.test(language))?.[1] ?? "windows-1252";
  return { text: new TextDecoder(guess).decode(data), guess };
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
      if (Object.hasOwn(out, v)) continue;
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
  const missing = variablesUsed(spec).filter((v) => !(Object.hasOwn(values, v) && values[v].trim()));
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
    const filled = pattern.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, raw: string) => (Object.hasOwn(values, variableName(raw)) ? values[variableName(raw)] : ""));
    const base = slugName(filled, 80) || `copy-${i + 1}`;
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    if (n === 1) return base;
    let name = `${base}-${n}`;
    while (used.has(name)) name += "-x";
    used.set(name, 1);
    return name;
  });
}
