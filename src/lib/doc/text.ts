import type { Block, DocSpec } from "./types";

/** Every piece of customer-visible text in a block, passed through `fn`. */
export function mapText(b: Block, fn: (s: string) => string): Block {
  const opt = (s: string | undefined) => (s === undefined ? s : fn(s));
  switch (b.type) {
    case "heading": case "paragraph": return { ...b, text: fn(b.text) };
    case "list": case "checklist": return { ...b, items: b.items.map(fn) };
    case "quote": return { ...b, text: fn(b.text), attribution: opt(b.attribution) };
    case "callout": return { ...b, title: opt(b.title), text: fn(b.text) };
    case "table": return { ...b, columns: b.columns.map(fn), rows: b.rows.map((r) => r.map(fn)) };
    case "lines": return { ...b, label: opt(b.label) };
    case "prompt": return { ...b, question: fn(b.question) };
    case "tracker": return { ...b, title: opt(b.title), rows: b.rows.map(fn), columns: b.columns.map(fn) };
    case "calendar": return { ...b, note: opt(b.note) };
    case "image": return { ...b, caption: opt(b.caption) };
    default: return b;
  }
}

export function textsOf(b: Block): string[] {
  const out: string[] = [];
  mapText(b, (s) => (out.push(s), s));
  return out.filter((s) => s !== "");
}

const TOKEN = /\{\{\s*([^{}]{1,60}?)\s*\}\}/g;

/** "First name" and "first_name" are the same variable. */
export function variableName(raw: string): string {
  const s = raw.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  return /^[a-z]/.test(s) ? s : s ? `v_${s}`.slice(0, 40) : "";
}

export function tokensIn(text: string): string[] {
  return [...text.matchAll(TOKEN)].map((m) => variableName(m[1])).filter(Boolean);
}

export const fillText = (text: string, values: Record<string, string>): string =>
  text.replace(TOKEN, (whole, raw: string) => {
    const name = variableName(raw);
    return Object.hasOwn(values, name) ? values[name] : whole;
  });

/** Names used anywhere in the document, in reading order. */
export function variablesUsed(spec: DocSpec): string[] {
  const texts = [spec.title, ...spec.pages.flatMap((p) => p.blocks.flatMap(textsOf))];
  return [...new Set(texts.flatMap(tokensIn))];
}

export function fillDocument(spec: DocSpec, values: Record<string, string>): DocSpec {
  const fill = (s: string) => fillText(s, values);
  return { ...spec, title: fill(spec.title), pages: spec.pages.map((p) => ({ ...p, blocks: p.blocks.map((b) => mapText(b, fill)) })) };
}

export const sampleValues = (spec: DocSpec): Record<string, string> => Object.fromEntries((spec.variables ?? []).filter((v) => v.sample).map((v) => [v.name, v.sample]));

/** The document as a customer sees it: variables replaced by their sample values. */
export const withSamples = (spec: DocSpec): DocSpec => (spec.variables?.length ? fillDocument(spec, sampleValues(spec)) : spec);
