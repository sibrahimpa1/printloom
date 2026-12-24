import type { SheetSpec } from "../sheet/types";
import { getPreset } from "../doc/themes";
import { newId, type Block, type DocSpec } from "../doc/types";
import type { AiBlock, AiDoc, GenerateParams } from "./schemas";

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

export function sheetTheme(styleId: string): SheetSpec["theme"] {
  const pal = getPreset(styleId).theme.palette;
  // Dark presets don't suit a grid; fall back to a light surface.
  const dark = getPreset(styleId).id === "dark-luxe";
  return { primary: dark ? "#1F2230" : pal.primary, accent: pal.accent, surface: dark ? "#F5EFE3" : pal.surface, font: "Calibri" };
}
