import { z } from "zod";

/**
 * What Claude returns for a document: content and structure only. Layout
 * details (ids, theme, fonts, page size) are added by Printloom afterwards so
 * the model can't produce an invalid or off-brand design.
 */
const aiBlock = z.discriminatedUnion("type", [
  z.object({ type: z.literal("heading"), text: z.string(), level: z.number().int().describe("1 = page title, 2 = section, 3 = sub-section") }),
  z.object({ type: z.literal("paragraph"), text: z.string().describe("1–4 sentences. **bold** and *italic* allowed.") }),
  z.object({ type: z.literal("list"), items: z.array(z.string()), ordered: z.boolean() }),
  z.object({ type: z.literal("checklist"), items: z.array(z.string()) }),
  z.object({ type: z.literal("quote"), text: z.string(), attribution: z.string() }),
  z.object({ type: z.literal("callout"), title: z.string(), text: z.string(), tone: z.enum(["info", "tip", "warning"]) }),
  z.object({ type: z.literal("table"), columns: z.array(z.string()), rows: z.array(z.array(z.string())).describe("Use empty strings for fill-in cells") }),
  z.object({ type: z.literal("lines"), count: z.number().int().describe("1–20 writing lines"), label: z.string() }),
  z.object({ type: z.literal("prompt"), question: z.string(), lines: z.number().int().describe("1–8 answer lines") }),
  z.object({ type: z.literal("tracker"), title: z.string(), rows: z.array(z.string()), columns: z.array(z.string()) }),
  z.object({ type: z.literal("calendar"), year: z.number().int(), month: z.number().int(), note: z.string() }),
  z.object({ type: z.literal("divider") }),
]);

export const aiDocSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  pages: z.array(
    z.object({
      layout: z.enum(["cover", "standard", "two-column", "centered"]),
      blocks: z.array(aiBlock),
    }),
  ),
});

export type AiDoc = z.infer<typeof aiDocSchema>;
export type AiBlock = AiDoc["pages"][number]["blocks"][number];

export interface GenerateParams {
  kind: "document" | "spreadsheet";
  category: string;
  topic: string;
  niche: string;
  audience: string;
  styleId: string;
  pages: number;
  tone: string;
  pageSize: "letter" | "a4";
  currency: string;
  instructions: string;
}

export const generateParamsSchema = z.object({
  kind: z.enum(["document", "spreadsheet"]),
  category: z.string().min(1).max(60),
  topic: z.string().trim().min(3).max(160),
  niche: z.string().trim().max(80).default(""),
  audience: z.string().trim().max(80).default(""),
  styleId: z.string().max(40).default("minimal"),
  pages: z.coerce.number().int().min(1).max(40).default(6),
  tone: z.string().max(40).default("Warm & encouraging"),
  pageSize: z.enum(["letter", "a4"]).default("letter"),
  currency: z.string().max(5).default("USD"),
  instructions: z.string().trim().max(1000).default(""),
});
