import type { DocSpec } from "../doc/types";
import { getCategory } from "../catalog";
import { buildSheetSpec, getBlueprint } from "../sheet/blueprints";
import type { SheetSpec } from "../sheet/types";
import { assembleDoc, sheetTheme } from "./assemble";
import { demoDocument } from "./demo";
import type { GenerateParams } from "./schemas";

/** What a brief becomes when no model is connected: the real layout on built-in sample content. */
export const sampleDocument = (p: GenerateParams): DocSpec => assembleDoc(demoDocument(p), p);

export const sheetContext = (p: GenerateParams) => ({ title: p.topic, subtitle: p.niche, currency: p.currency, category: p.category, theme: sheetTheme(p.styleId) });

export function sampleSpreadsheet(p: GenerateParams): SheetSpec {
  const cat = getCategory(p.category);
  if (!cat?.blueprint) throw new Error(`Unknown spreadsheet category: ${p.category}`);
  const bp = getBlueprint(cat.blueprint);
  return buildSheetSpec(bp.id, bp.demo({ niche: p.niche || "Personal", title: p.topic, currency: p.currency }), sheetContext(p));
}
