import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { env, features } from "../env";
import { getCategory } from "../catalog";
import { getPreset } from "../doc/themes";
import { newId, type Block, type DocSpec } from "../doc/types";
import { getBlueprint, buildSheetSpec } from "../sheet/blueprints";
import type { SheetSpec } from "../sheet/types";
import { aiDocSchema, type AiBlock, type AiDoc, type GenerateParams } from "./schemas";
import { demoDocument } from "./demo";
import { costUsd } from "./pricing";

export interface GenerationResult<S> {
  spec: S;
  model: string;
  demo: boolean;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

/** A failure whose message is written for the customer. Everything else stays in the log. */
export class UserFacingGenerationError extends Error {}

let client: Anthropic | null = null;
function anthropic(): Anthropic {
  client ??= new Anthropic({ apiKey: env.anthropicKey, maxRetries: 3, timeout: 10 * 60 * 1000 });
  return client;
}

const SYSTEM = `You are the content engine of Printloom, an app that creates printable digital products (planners, e-books, workbooks, spreadsheets…) that creators sell on Etsy, Shopify and their own sites.
Write original, specific, genuinely useful content for the requested niche and audience — never filler or lorem ipsum.
The layout is rendered from your structure, so think in printable pages: each page must fit on one sheet of paper (roughly 250–350 words of prose, or one table/tracker plus a few short blocks).
Use the right building blocks for printables: tables with empty cells to fill in, trackers, writing lines, prompts with answer lines, checklists and callouts.
Never include URLs, real people's private data, or trademarks of other brands.`;

function docPrompt(p: GenerateParams): string {
  const cat = getCategory(p.category);
  const preset = getPreset(p.styleId);
  const year = new Date().getFullYear();
  return `Create a ${cat?.name ?? p.category} titled or about: "${p.topic}".
Niche: ${p.niche || "general"}. Audience: ${p.audience || "general"}. Tone: ${p.tone}. Visual style: ${preset.name} (${preset.mood}).
Exactly ${p.pages} page(s).
Recommended structure: ${cat?.structure ?? "cover, content pages, closing page"}.
Rules:
- Page 1 uses layout "cover" (a short uppercase kicker paragraph, a level-1 heading, a divider, a one-line subtitle paragraph) unless the product is a single-page invitation/print, which uses "centered".
- Use "two-column" only for dense reference pages (recipes, glossaries).
- Calendar blocks use real months starting from next month (current year ${year}).
- Keep tables to at most 12 rows and 5 columns; trackers to at most 10 rows and 16 columns.
${p.instructions ? `Extra instructions from the creator: ${p.instructions}` : ""}`;
}

/** Turn the model's content into a full DocSpec with ids and theme. */
export function assembleDoc(ai: AiDoc, p: GenerateParams): DocSpec {
  const preset = getPreset(p.styleId);
  const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)));
  const toBlock = (b: AiBlock): Block | null => {
    const id = newId();
    switch (b.type) {
      case "heading": return { id, type: "heading", text: b.text, level: clamp(b.level, 1, 3) };
      case "paragraph": return { id, type: "paragraph", text: b.text };
      case "list": return { id, type: "list", items: b.items, ordered: b.ordered };
      case "checklist": return { id, type: "checklist", items: b.items };
      case "quote": return { id, type: "quote", text: b.text, attribution: b.attribution };
      case "callout": return { id, type: "callout", title: b.title, text: b.text, tone: b.tone };
      case "table": return { id, type: "table", columns: b.columns.slice(0, 6), rows: b.rows.slice(0, 16) };
      case "lines": return { id, type: "lines", count: clamp(b.count, 1, 30), label: b.label };
      case "prompt": return { id, type: "prompt", question: b.question, lines: clamp(b.lines, 1, 12) };
      case "tracker": return { id, type: "tracker", title: b.title, rows: b.rows.slice(0, 14), columns: b.columns.slice(0, 31) };
      case "calendar": return { id, type: "calendar", year: clamp(b.year, 2000, 2100), month: clamp(b.month, 1, 12), weekStart: "mon", note: b.note };
      case "divider": return { id, type: "divider" };
      default: return null;
    }
  };
  return {
    version: 1,
    kind: "document",
    title: ai.title,
    subtitle: ai.subtitle,
    category: p.category,
    theme: { ...preset.theme, pageSize: p.pageSize },
    pages: ai.pages.map((pg) => ({ id: newId("p"), layout: pg.layout, blocks: pg.blocks.map(toBlock).filter((x): x is Block => !!x) })),
  };
}

export async function generateDocument(p: GenerateParams): Promise<GenerationResult<DocSpec>> {
  if (!features.aiLive) {
    return { spec: assembleDoc(demoDocument(p), p), model: "demo", demo: true, inputTokens: 0, outputTokens: 0, costUsd: 0 };
  }
  const model = env.anthropicModel;
  const stream = anthropic().beta.messages.stream({
    model,
    max_tokens: 64000,
    system: SYSTEM,
    // Route policy refusals to Anthropic's recommended fallback model server-side.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    thinking: { type: "adaptive" },
    output_config: { effort: "medium", format: zodOutputFormat(aiDocSchema) },
    messages: [{ role: "user", content: docPrompt(p) }],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") throw new UserFacingGenerationError("The AI declined this request. Try rephrasing the topic.");
  if (msg.stop_reason === "max_tokens") throw new UserFacingGenerationError("The document was too long to generate in one go. Try fewer pages.");
  const parsed = (msg as unknown as { parsed_output?: AiDoc | null }).parsed_output ?? parseText(msg.content);
  const ai = aiDocSchema.parse(parsed);
  if (!ai.pages.length) throw new UserFacingGenerationError("The AI returned an empty document.");
  return {
    spec: assembleDoc(ai, p),
    model: msg.model ?? model,
    demo: false,
    inputTokens: msg.usage.input_tokens,
    outputTokens: msg.usage.output_tokens,
    costUsd: costUsd(model, msg.usage.input_tokens, msg.usage.output_tokens),
  };
}

function parseText(content: Anthropic.Beta.BetaContentBlock[]): unknown {
  const text = content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
  return JSON.parse(text);
}

export function sheetTheme(styleId: string): SheetSpec["theme"] {
  const pal = getPreset(styleId).theme.palette;
  // Dark presets don't suit a grid; fall back to a light surface.
  const dark = getPreset(styleId).id === "dark-luxe";
  return { primary: dark ? "#1F2230" : pal.primary, accent: pal.accent, surface: dark ? "#F5EFE3" : pal.surface, font: "Calibri" };
}

export async function generateSpreadsheet(p: GenerateParams): Promise<GenerationResult<SheetSpec>> {
  const cat = getCategory(p.category);
  if (!cat?.blueprint) throw new Error(`Unknown spreadsheet category: ${p.category}`);
  const bp = getBlueprint(cat.blueprint);
  const ctx = { title: p.topic, subtitle: p.niche, currency: p.currency, category: p.category, theme: sheetTheme(p.styleId) };
  if (!features.aiLive) {
    const content = bp.demo({ niche: p.niche || "Personal", title: p.topic, currency: p.currency });
    return { spec: buildSheetSpec(bp.id, content, ctx), model: "demo", demo: true, inputTokens: 0, outputTokens: 0, costUsd: 0 };
  }
  const model = env.anthropicModel;
  const year = new Date().getFullYear();
  const stream = anthropic().beta.messages.stream({
    model,
    max_tokens: 32000,
    system: SYSTEM,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    thinking: { type: "adaptive" },
    output_config: { effort: "low", format: zodOutputFormat(bp.contentSchema) },
    messages: [{
      role: "user",
      content: `Fill in the data for a "${bp.name}" spreadsheet titled "${p.topic}".
Niche: ${p.niche || "general"}. Audience: ${p.audience || "general"}. Currency: ${p.currency}. Current year: ${year}.
${bp.guidance}
Formulas, formatting and charts are built by Printloom — you only provide realistic inputs and labels.
${p.instructions ? `Extra instructions from the creator: ${p.instructions}` : ""}`,
    }],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") throw new UserFacingGenerationError("The AI declined this request. Try rephrasing the topic.");
  if (msg.stop_reason === "max_tokens") throw new UserFacingGenerationError("The spreadsheet was too long to generate in one go. Try a simpler topic.");
  const parsed = (msg as unknown as { parsed_output?: unknown }).parsed_output ?? parseText(msg.content);
  return {
    spec: buildSheetSpec(bp.id, parsed, ctx),
    model: msg.model ?? model,
    demo: false,
    inputTokens: msg.usage.input_tokens,
    outputTokens: msg.usage.output_tokens,
    costUsd: costUsd(model, msg.usage.input_tokens, msg.usage.output_tokens),
  };
}
