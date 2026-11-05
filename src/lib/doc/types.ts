import { z } from "zod";

/**
 * DocSpec — the single source of truth for a document product.
 * Claude produces the content part, the editor mutates it, and the HTML, PDF and
 * DOCX exporters all render from it. Keep it plain JSON (stored in Postgres jsonb).
 */

export const paletteSchema = z.object({
  primary: z.string(),
  secondary: z.string(),
  accent: z.string(),
  background: z.string(),
  surface: z.string(),
  text: z.string(),
  muted: z.string(),
});

export const themeSchema = z.object({
  styleId: z.string(),
  palette: paletteSchema,
  headingFont: z.string(),
  bodyFont: z.string(),
  baseSize: z.number().min(8).max(18),
  pageSize: z.enum(["letter", "a4"]),
  margins: z.enum(["narrow", "normal", "wide"]),
  ornament: z.enum(["none", "band", "frame", "corner", "dots"]),
  radius: z.number().min(0).max(24),
});

const id = z.string();

export const blockSchema = z.discriminatedUnion("type", [
  z.object({ id, type: z.literal("heading"), text: z.string(), level: z.number().int().min(1).max(3) }),
  z.object({ id, type: z.literal("paragraph"), text: z.string(), align: z.enum(["left", "center", "right"]).optional() }),
  z.object({ id, type: z.literal("list"), items: z.array(z.string()), ordered: z.boolean().optional() }),
  z.object({ id, type: z.literal("checklist"), items: z.array(z.string()) }),
  z.object({ id, type: z.literal("quote"), text: z.string(), attribution: z.string().optional() }),
  z.object({ id, type: z.literal("callout"), title: z.string().optional(), text: z.string(), tone: z.enum(["info", "tip", "warning"]) }),
  z.object({ id, type: z.literal("table"), columns: z.array(z.string()), rows: z.array(z.array(z.string())) }),
  z.object({ id, type: z.literal("lines"), count: z.number().int().min(1).max(40), label: z.string().optional() }),
  z.object({ id, type: z.literal("prompt"), question: z.string(), lines: z.number().int().min(1).max(20) }),
  z.object({ id, type: z.literal("tracker"), title: z.string().optional(), rows: z.array(z.string()), columns: z.array(z.string()) }),
  z.object({ id, type: z.literal("calendar"), year: z.number().int(), month: z.number().int().min(1).max(12), weekStart: z.enum(["sun", "mon"]).optional(), note: z.string().optional() }),
  z.object({ id, type: z.literal("image"), assetId: z.string().optional(), url: z.string().optional(), caption: z.string().optional(), height: z.number().int().min(40).max(900) }),
  z.object({ id, type: z.literal("divider") }),
  z.object({ id, type: z.literal("spacer"), size: z.number().int().min(4).max(400) }),
]);

export const pageSchema = z.object({
  id,
  layout: z.enum(["cover", "standard", "two-column", "centered"]),
  blocks: z.array(blockSchema),
});

export const docSpecSchema = z.object({
  version: z.literal(1),
  kind: z.literal("document"),
  title: z.string(),
  subtitle: z.string().optional(),
  author: z.string().optional(),
  category: z.string(),
  theme: themeSchema,
  pages: z.array(pageSchema),
});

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
