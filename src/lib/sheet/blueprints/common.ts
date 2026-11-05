import { z } from "zod";
import type { SheetSpec, Sheet } from "../types";

export interface BlueprintContext {
  title: string;
  subtitle?: string;
  currency: string;
  category: string;
  theme: SheetSpec["theme"];
}

export interface Blueprint<C> {
  id: string;
  name: string;
  /** Zod schema for the content Claude writes (structured output). */
  contentSchema: z.ZodType<C>;
  /** Instructions for the model about what good content looks like. */
  guidance: string;
  /** Deterministic, realistic content used in demo mode and for templates. */
  demo(input: { niche: string; title: string; currency: string }): C;
  build(content: C, ctx: BlueprintContext): Sheet[];
}

export function wrapSpec(sheets: Sheet[], ctx: BlueprintContext, blueprint: string): SheetSpec {
  return {
    version: 1,
    kind: "spreadsheet",
    title: ctx.title,
    subtitle: ctx.subtitle,
    category: ctx.category,
    blueprint,
    currency: ctx.currency,
    theme: ctx.theme,
    sheets,
  };
}

export const CURRENCIES: Record<string, { symbol: string; after?: boolean }> = {
  USD: { symbol: "$" }, EUR: { symbol: "€", after: true }, GBP: { symbol: "£" }, CAD: { symbol: "CA$" },
  AUD: { symbol: "A$" }, BAM: { symbol: "KM", after: true }, CHF: { symbol: "CHF ", }, JPY: { symbol: "¥" }, INR: { symbol: "₹" },
};

export function currencyFormat(code: string): string {
  const c = CURRENCIES[code] ?? CURRENCIES.USD;
  const decimals = code === "JPY" ? "" : ".00";
  return c.after ? `#,##0${decimals} "${c.symbol}";-#,##0${decimals} "${c.symbol}"` : `"${c.symbol}"#,##0${decimals};-"${c.symbol}"#,##0${decimals}`;
}

/** Tiny seeded PRNG so demo data is varied but stable for a given niche. */
export function rng(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
    return ((h >>> 0) % 100000) / 100000;
  };
}

export function nextMonth(): { year: number; month: number } {
  const d = new Date();
  const m = d.getMonth() + 2;
  return m > 12 ? { year: d.getFullYear() + 1, month: 1 } : { year: d.getFullYear(), month: m };
}
