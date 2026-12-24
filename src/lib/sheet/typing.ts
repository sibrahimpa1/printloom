import type { Cell } from "./types";
import { isoDate, readDate, readNumber } from "./number";

/** A cell as the formula bar shows it: dates as dates and rates as percentages, so what is shown can be typed back. */
export function cellText(c: Cell | null | undefined): string {
  if (!c) return "";
  if (c.f) return `=${c.f}`;
  if (c.v === null || c.v === undefined) return "";
  if (typeof c.v === "number" && c.fmt === "date") return isoDate(c.v);
  if (typeof c.v === "number" && c.fmt === "percent") return `${Number((c.v * 100).toPrecision(12))}%`;
  return String(c.v);
}

/** The cell after somebody typed into it. The format says how to read what they wrote. */
export function typedCell(before: Cell | null | undefined, text: string, monthFirst = false): Cell {
  const cell: Cell = { ...(before ?? { s: "input" }), f: undefined, v: undefined }, t = text.trim();
  if (t.startsWith("=") && t.length > 1) return { ...cell, f: t.slice(1).trim() };
  if (!t) return { ...cell, v: null };
  if (cell.fmt === "text") return { ...cell, v: t };
  if (cell.fmt === "date") return { ...cell, v: readDate(t, monthFirst) ?? (/^\d{4,6}$/.test(t) ? Number(t) : t) };
  // Without a number format, "0042" is an invoice number and "5 KM" a distance.
  if (!cell.fmt && /^0\d|\p{L}/u.test(t)) return { ...cell, v: t };
  const n = readNumber(t);
  if (n === null) return { ...cell, v: t };
  // As in Excel, 20 in a percentage cell is 20%.
  return { ...cell, v: cell.fmt === "percent" && !t.endsWith("%") && Math.abs(n) >= 1 ? Number((n / 100).toPrecision(15)) : n };
}
