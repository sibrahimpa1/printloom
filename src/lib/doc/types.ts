import { z } from "zod";
import { FONTS } from "./fonts";
import { VARIABLE } from "./text";

/**
 * DocSpec — the single source of truth for a document product.
 * Claude produces the content part, the editor mutates it, and the HTML, PDF and
 * DOCX exporters all render from it. Keep it plain JSON (stored in Postgres jsonb).
 */

/**
 * Theme values end up inside a <style> element, in the editor and in the server's
 * PDF browser, so they are closed sets: hex colours and known fonts, nothing else.
 */
export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a #rrggbb colour");
const fontName = z.string().refine((f) => FONTS.some((x) => x.name === f), "Unknown font");
const slug = z.string().regex(/^[a-z0-9-]{1,40}$/);

export const paletteSchema = z.object({
  primary: hexColor,
  secondary: hexColor,
  accent: hexColor,
  background: hexColor,
  surface: hexColor,
  text: hexColor,
  muted: hexColor,
});

export const themeSchema = z.object({
  styleId: slug,
  palette: paletteSchema,
  headingFont: fontName,
  bodyFont: fontName,
  baseSize: z.number().min(8).max(18),
  pageSize: z.enum(["letter", "a4"]),
  margins: z.enum(["narrow", "normal", "wide"]),
  ornament: z.enum(["none", "band", "frame", "corner", "dots"]),
  radius: z.number().min(0).max(24),
});

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const str = z.string().max(20_000);
const cells = (n: number) => z.array(str).max(n);

export const blockSchema = z.discriminatedUnion("type", [
  z.object({ id, type: z.literal("heading"), text: str, level: z.number().int().min(1).max(3) }),
  z.object({ id, type: z.literal("paragraph"), text: str, align: z.enum(["left", "center", "right"]).optional() }),
  z.object({ id, type: z.literal("list"), items: cells(200), ordered: z.boolean().optional() }),
  z.object({ id, type: z.literal("checklist"), items: cells(200) }),
  z.object({ id, type: z.literal("quote"), text: str, attribution: str.optional() }),
  z.object({ id, type: z.literal("callout"), title: str.optional(), text: str, tone: z.enum(["info", "tip", "warning"]) }),
  z.object({ id, type: z.literal("table"), columns: cells(20), rows: z.array(cells(20)).max(200) }),
  z.object({ id, type: z.literal("lines"), count: z.number().int().min(1).max(40), label: str.optional() }),
  z.object({ id, type: z.literal("prompt"), question: str, lines: z.number().int().min(1).max(20) }),
  z.object({ id, type: z.literal("tracker"), title: str.optional(), rows: cells(60), columns: cells(40) }),
  z.object({ id, type: z.literal("calendar"), year: z.number().int().min(1900).max(2200), month: z.number().int().min(1).max(12), weekStart: z.enum(["sun", "mon"]).optional(), note: str.optional() }),
  // Images are uploaded assets only. There is no URL field: the server renders this spec, and must never fetch an address a user typed.
  z.object({ id, type: z.literal("image"), assetId: z.uuid().optional(), caption: str.optional(), height: z.number().int().min(40).max(900), widthPct: z.number().int().min(20).max(100).optional() }),
  z.object({ id, type: z.literal("divider") }),
  z.object({ id, type: z.literal("spacer"), size: z.number().int().min(4).max(400) }),
]);

export const pageSchema = z.object({
  id,
  layout: z.enum(["cover", "standard", "two-column", "centered"]),
  /** Shrinks the page's content to make it fit: 0.9 = 90%. */
  fit: z.number().min(0.6).max(1).optional(),
  blocks: z.array(blockSchema).max(200),
});

/** `{{first_name}}` in any text is filled from here, or from a row of a customer list. */
export const variableSchema = z.object({ name: z.string().regex(VARIABLE, "Use letters, numbers and underscores"), sample: z.string().max(300) });

/** Where the file will be printed. It decides bleed, minimum resolution and which checks matter. */
export const printSchema = z.object({
  target: z.enum(["home", "shop", "screen"]), bleed: z.boolean(), marks: z.boolean(),
  /** How pages share a sheet of paper. "double" is the next paper size up. */
  layout: z.object({ kind: z.enum(["booklet", "two", "four"]), paper: z.enum(["same", "double"]), sides: z.union([z.literal(1), z.literal(2)]), copies: z.number().int().min(1).max(500) }).optional(),
});

export const docSpecSchema = z.object({
  version: z.literal(1),
  kind: z.literal("document"),
  title: z.string().max(300),
  subtitle: str.optional(),
  author: z.string().max(200).optional(),
  category: z.string().max(60),
  theme: themeSchema,
  print: printSchema.optional(),
  variables: z.array(variableSchema).max(40).refine((v) => new Set(v.map((x) => x.name)).size === v.length, "Variable names must be unique").optional(),
  pages: z.array(pageSchema).min(1).max(120),
});

export type Variable = z.infer<typeof variableSchema>;
export type PrintSettings = z.infer<typeof printSchema>;
export type PrintLayout = NonNullable<PrintSettings["layout"]>;
export const DEFAULT_PRINT: PrintSettings = { target: "home", bleed: false, marks: false };
export type Palette = z.infer<typeof paletteSchema>;
export type Theme = z.infer<typeof themeSchema>;
export type Block = z.infer<typeof blockSchema>;
export type BlockType = Block["type"];
export type Page = z.infer<typeof pageSchema>;
export type DocSpec = z.infer<typeof docSpecSchema>;

let counter = 0;
export function newId(prefix = "b"): string {
  counter = (counter + 1) % 1_000_000;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Default content for a freshly inserted block in the editor. */
export function blankBlock(type: BlockType): Block {
  const bid = newId();
  const now = new Date();
  switch (type) {
    case "heading": return { id: bid, type, text: "New heading", level: 2 };
    case "paragraph": return { id: bid, type, text: "Write something here…" };
    case "list": return { id: bid, type, items: ["First point", "Second point"] };
    case "checklist": return { id: bid, type, items: ["First task", "Second task"] };
    case "quote": return { id: bid, type, text: "A short, memorable quote.", attribution: "" };
    case "callout": return { id: bid, type, title: "Tip", text: "Add a helpful tip here.", tone: "tip" };
    case "table": return { id: bid, type, columns: ["Item", "Notes"], rows: [["", ""], ["", ""], ["", ""]] };
    case "lines": return { id: bid, type, count: 5, label: "Notes" };
    case "prompt": return { id: bid, type, question: "What would make today great?", lines: 3 };
    case "tracker": return { id: bid, type, title: "Habit tracker", rows: ["Habit 1", "Habit 2", "Habit 3"], columns: ["M", "T", "W", "T", "F", "S", "S"] };
    case "calendar": return { id: bid, type, year: now.getFullYear(), month: now.getMonth() + 1, weekStart: "mon" };
    case "image": return { id: bid, type, height: 220, caption: "" };
    case "divider": return { id: bid, type };
    case "spacer": return { id: bid, type, size: 24 };
  }
}

export const BLOCK_LABELS: Record<BlockType, string> = {
  heading: "Heading", paragraph: "Paragraph", list: "Bullet list", checklist: "Checklist", quote: "Quote",
  callout: "Callout", table: "Table", lines: "Writing lines", prompt: "Question + lines", tracker: "Tracker grid",
  calendar: "Month calendar", image: "Image", divider: "Divider", spacer: "Spacer",
};
