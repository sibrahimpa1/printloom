import ExcelJS from "exceljs";
import type { Cell, SheetSpec } from "./types";
import { evaluateSpec, isErrorValue } from "./evaluate";
import { injectCharts } from "./charts";
import { currencyFormat } from "./blueprints/common";

const argb = (hex: string) => `FF${hex.replace("#", "").toUpperCase().slice(0, 6)}`;

function mix(hexA: string, hexB: string, t: number): string {
  const a = hexA.replace("#", "");
  const b = hexB.replace("#", "");
  const ch = (i: number) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t);
  return `#${[0, 2, 4].map((i) => ch(i).toString(16).padStart(2, "0")).join("")}`;
}

export function numFmt(cell: Cell, currency: string): string | undefined {
  switch (cell.fmt) {
    case "currency": return currencyFormat(currency);
    case "percent": return "0.0%";
    case "integer": return "#,##0";
    case "plain": return "0";
    case "number": return "#,##0.##";
    case "date": return "d mmm yyyy";
    default: return undefined;
  }
}

/**
 * Build a real .xlsx: live formulas (with cached results so every viewer shows
 * numbers immediately), styles, merges, frozen panes, data validation,
 * conditional formatting and native charts.
 */
export async function buildXlsx(spec: SheetSpec, opts: { cacheResults?: boolean } = {}): Promise<Buffer> {
  const cacheResults = opts.cacheResults ?? true;
  const { values } = evaluateSpec(spec);
  const wb = new ExcelJS.Workbook();
  wb.creator = "Printloom";
  wb.title = spec.title;
  wb.created = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };
  const th = spec.theme;
  const border = { style: "thin" as const, color: { argb: argb(mix(th.primary, "#FFFFFF", 0.8)) } };
  const surface = argb(th.surface);
  const font = th.font;

  for (const sheet of spec.sheets) {
    const ws = wb.addWorksheet(sheet.name, {
      properties: { tabColor: sheet.tabColor ? { argb: argb(sheet.tabColor) } : undefined, defaultRowHeight: 18 },
      views: [{ state: sheet.freeze ? "frozen" : "normal", xSplit: sheet.freeze?.cols ?? 0, ySplit: sheet.freeze?.rows ?? 0, showGridLines: false }],
      pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });
    sheet.colWidths.forEach((w, i) => (ws.getColumn(i + 1).width = w));

    sheet.rows.forEach((line, r) => {
      line.forEach((cell, c) => {
        if (!cell) return;
        const xc = ws.getCell(r + 1, c + 1);
        if (cell.f) {
          const result = values[sheet.name]?.[r]?.[c];
          xc.value = { formula: cell.f, result: !cacheResults || result === null || isErrorValue(result) ? undefined : result } as ExcelJS.CellFormulaValue;
        } else if (cell.v !== undefined && cell.v !== null && cell.v !== "") {
          xc.value = cell.fmt === "date" && typeof cell.v === "number" ? new Date(Date.UTC(1899, 11, 30) + cell.v * 86400000) : cell.v;
        }
        const fmt = numFmt(cell, spec.currency);
        if (fmt) xc.numFmt = fmt;
        xc.font = { name: font, size: 10, color: { argb: "FF1F2937" } };
        xc.alignment = { vertical: "middle", horizontal: cell.fmt === "text" || !cell.fmt ? "left" : undefined };
        switch (cell.s) {
          case "title":
            xc.font = { name: font, size: 20, bold: true, color: { argb: argb(th.primary) } };
            ws.getRow(r + 1).height = 32;
            break;
          case "subtitle":
            xc.font = { name: font, size: 10, italic: true, color: { argb: "FF6B7280" } };
            break;
          case "section":
            xc.font = { name: font, size: 12, bold: true, color: { argb: argb(th.primary) } };
            break;
          case "header":
            xc.font = { name: font, size: 10, bold: true, color: { argb: "FFFFFFFF" } };
            xc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: argb(th.primary) } };
            xc.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
            ws.getRow(r + 1).height = 22;
            break;
          case "label":
            xc.font = { name: font, size: 10, bold: true, color: { argb: "FF374151" } };
            xc.border = { bottom: border };
            break;
          case "input":
            xc.font = { name: font, size: 10, color: { argb: "FF1D4ED8" } };
            xc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: surface } };
            xc.border = { bottom: border, left: border, right: border, top: border };
            xc.protection = { locked: false };
            break;
          case "calc":
            xc.border = { bottom: border };
            break;
          case "total":
            xc.font = { name: font, size: 10, bold: true, color: { argb: "FF111827" } };
            xc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: argb(mix(th.primary, "#FFFFFF", 0.88)) } };
            xc.border = { top: { style: "medium", color: { argb: argb(th.primary) } } };
            break;
          case "note":
            xc.font = { name: font, size: 9, italic: true, color: { argb: "FF6B7280" } };
            break;
          case "kpiLabel":
            xc.font = { name: font, size: 8, bold: true, color: { argb: "FF6B7280" } };
            xc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: argb(mix(th.accent, "#FFFFFF", 0.85)) } };
            xc.alignment = { vertical: "bottom", horizontal: "left" };
            break;
          case "kpi":
            xc.font = { name: font, size: 16, bold: true, color: { argb: argb(th.primary) } };
            xc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: argb(mix(th.accent, "#FFFFFF", 0.85)) } };
            xc.alignment = { vertical: "middle", horizontal: "left" };
            ws.getRow(r + 1).height = 28;
            break;
        }
      });
    });

    for (const m of sheet.merges) ws.mergeCells(m);

    const dv = (ws as unknown as { dataValidations: { add: (ref: string, v: ExcelJS.DataValidation) => void } }).dataValidations;
    for (const v of sheet.validations) {
      const common = { allowBlank: true, showErrorMessage: true, showInputMessage: !!v.prompt, promptTitle: v.prompt ? "Tip" : undefined, prompt: v.prompt, errorTitle: "Invalid value", error: v.kind === "list" ? "Please pick a value from the list." : "Please enter a valid value." };
      if (v.kind === "list") {
        const formula = v.listRef ?? `"${(v.list ?? []).join(",")}"`;
        dv.add(v.ref, { type: "list", formulae: [formula], ...common });
      } else if (v.kind === "date") {
        dv.add(v.ref, { type: "date", operator: "greaterThan", formulae: [new Date(Date.UTC(1990, 0, 1))], ...common });
      } else {
        const between = v.min !== undefined && v.max !== undefined;
        dv.add(v.ref, {
          type: v.kind,
          operator: between ? "between" : v.min !== undefined ? "greaterThanOrEqual" : "lessThanOrEqual",
          formulae: between ? [v.min, v.max] : [v.min ?? v.max ?? 0],
          ...common,
        });
      }
    }

    let priority = 1;
    for (const cf of sheet.conditional) {
      if (cf.kind === "negativeRed") {
        ws.addConditionalFormatting({ ref: cf.ref, rules: [{ type: "cellIs", operator: "lessThan", formulae: [0], priority: priority++, style: { font: { color: { argb: "FFDC2626" }, bold: true } } }] });
      } else if (cf.kind === "overBudget") {
        ws.addConditionalFormatting({ ref: cf.ref, rules: [{ type: "cellIs", operator: "greaterThan", formulae: [1], priority: priority++, style: { font: { color: { argb: "FFB91C1C" }, bold: true }, fill: { type: "pattern", pattern: "solid", bgColor: { argb: "FFFEE2E2" } } } }] });
      } else if (cf.kind === "equalsGreen") {
        const val = cf.value && !Number.isNaN(Number(cf.value)) ? Number(cf.value) : `"${cf.value ?? ""}"`;
        ws.addConditionalFormatting({ ref: cf.ref, rules: [{ type: "cellIs", operator: "equal", formulae: [val], priority: priority++, style: { font: { color: { argb: "FF166534" }, bold: true }, fill: { type: "pattern", pattern: "solid", bgColor: { argb: "FFDCFCE7" } } } }] });
      } else if (cf.kind === "dataBar") {
        ws.addConditionalFormatting({ ref: cf.ref, rules: [{ type: "dataBar", priority: priority++, minLength: 0, maxLength: 100, gradient: false, cfvo: [{ type: "num", value: 0 }, { type: "num", value: 1 }], color: { argb: argb(th.accent) } } as unknown as ExcelJS.ConditionalFormattingRule] });
      } else if (cf.kind === "colorScale") {
        ws.addConditionalFormatting({ ref: cf.ref, rules: [{ type: "colorScale", priority: priority++, cfvo: [{ type: "min" }, { type: "max" }], color: [{ argb: "FFFFFFFF" }, { argb: argb(th.accent) }] }] });
      }
    }
  }

  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  return injectCharts(buf, spec, values);
}
