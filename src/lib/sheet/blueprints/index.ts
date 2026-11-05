import type { Blueprint, BlueprintContext } from "./common";
import { wrapSpec } from "./common";
import { budgetBlueprint } from "./budget";
import { debtBlueprint } from "./debt";
import { savingsBlueprint } from "./savings";
import { dashboardBlueprint } from "./dashboard";
import { habitBlueprint } from "./habits";
import { invoiceBlueprint } from "./invoice";
import type { SheetSpec } from "../types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const BLUEPRINTS: Record<string, Blueprint<any>> = {
  budget: budgetBlueprint,
  debt: debtBlueprint,
  savings: savingsBlueprint,
  dashboard: dashboardBlueprint,
  habits: habitBlueprint,
  invoice: invoiceBlueprint,
};

export function getBlueprint(id: string) {
  const b = BLUEPRINTS[id];
  if (!b) throw new Error(`Unknown spreadsheet blueprint: ${id}`);
  return b;
}

/** Validate content against the blueprint's schema, then lay out the workbook. */
export function buildSheetSpec(blueprintId: string, content: unknown, ctx: BlueprintContext): SheetSpec {
  const bp = getBlueprint(blueprintId);
  const parsed = bp.contentSchema.parse(content);
  return wrapSpec(bp.build(parsed, ctx), ctx, blueprintId);
}

export { currencyFormat, CURRENCIES } from "./common";
export type { BlueprintContext } from "./common";
