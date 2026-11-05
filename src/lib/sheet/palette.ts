import type { SheetSpec } from "./types";

const hex = (c: string) => c.replace("#", "").toUpperCase().slice(0, 6);

export function seriesPalette(theme: SheetSpec["theme"]): string[] {
  return [theme.primary, theme.accent, "#94A3B8", "#F59E0B", "#10B981", "#8B5CF6", "#EC4899", "#06B6D4", "#84CC16", "#F97316", "#64748B", "#EF4444"].map(hex);
}
