import type { DocSpec, PrintLayout, Theme } from "./types";
import { PAGE_SIZES } from "./render-html";

/**
 * Pages arranged on real paper: a booklet to fold and staple, or several to a sheet to cut.
 * Pure arithmetic, in inches from the top left of the sheet. The PDF, the browser's print
 * dialog and the preview all draw the same plan.
 */
export interface Slot { copy: number; page: number | null; x: number; y: number; cell: number }
export interface PaperSheet { front: Slot[]; back: Slot[] | null }
export interface Cut { across: boolean; at: number }
export interface SheetPlan {
  w: number; h: number; paper: string;
  /** Size of a page on the sheet, against the page as designed. */
  scale: number; page: { w: number; h: number };
  sheets: PaperSheet[];
  cuts: Cut[];
  /** The printer setting that puts each back behind its front. Null when only one side is printed. */
  flip: "short" | "long" | null;
}

export const MAX_SHEET_PAGES = 4000;
export const TOO_MANY_PAGES = "That is more than 4,000 pages. Print fewer copies.";
const PAPERS = {
  a4: { same: { name: "A4", short: 8.27, long: 11.69 }, double: { name: "A3", short: 11.69, long: 16.54 } },
  letter: { same: { name: "Letter", short: 8.5, long: 11 }, double: { name: "Tabloid", short: 11, long: 17 } },
} as const;
export const paperName = (size: Theme["pageSize"], paper: PrintLayout["paper"]) => PAPERS[size][paper].name;

/** The layout chosen for a product, or the one that suits it: long ones fold, cards are cut. */
export const layoutOf = (spec: DocSpec): PrintLayout => spec.print?.layout ?? (spec.pages.length > 3 ? { kind: "booklet", paper: "same", sides: 2, copies: 1 } : { kind: "four", paper: "same", sides: spec.pages.length > 1 ? 2 : 1, copies: 4 });

export function planSheets(pages: number, copies: number, layout: PrintLayout, size: Theme["pageSize"]): SheetPlan {
  const paper = PAPERS[size][layout.paper], trim = PAGE_SIZES[size];
  const upright = layout.kind === "four";
  const w = upright ? paper.short : paper.long, h = upright ? paper.long : paper.short;
  const cols = 2, rows = upright ? 2 : 1, cells = cols * rows;
  const scale = Math.min(1, w / cols / trim.w, h / rows / trim.h);
  const page = { w: trim.w * scale, h: trim.h * scale };
  const left = (w - cols * page.w) / 2, top = (h - rows * page.h) / 2;
  const at = (cell: number) => ({ x: left + (cell % cols) * page.w, y: top + Math.floor(cell / cols) * page.h, cell });
  /** The paper is turned over sideways, so the back of the left cell is on the right. */
  const behind = (cell: number) => ({ ...at(cell + cols - 1 - 2 * (cell % cols)), cell });

  const sheets: PaperSheet[] = [];
  if (layout.kind === "booklet") {
    const total = Math.ceil(pages / 4) * 4;
    const slot = (copy: number, p: number, cell: number): Slot => ({ copy, page: p < pages ? p : null, ...at(cell) });
    for (let copy = 0; copy < copies; copy++) for (let i = 0; i < total / 4; i++) {
      sheets.push({
        front: [slot(copy, total - 1 - 2 * i, 0), slot(copy, 2 * i, 1)],
        back: [slot(copy, 2 * i + 1, 0), slot(copy, total - 2 - 2 * i, 1)],
      });
    }
  } else {
    const leaves = Math.ceil(pages / layout.sides), all = leaves * copies, count = Math.ceil(all / cells);
    // Cut the pile once and put the stacks on each other: everything is then in order.
    for (let s = 0; s < count; s++) {
      const front: Slot[] = [], back: Slot[] = [];
      for (let cell = 0; cell < cells; cell++) {
        const n = cell * count + s;
        if (n >= all) continue;
        const copy = Math.floor(n / leaves), p = (n % leaves) * layout.sides;
        front.push({ copy, page: p, ...at(cell) });
        if (layout.sides === 2) back.push({ copy, page: p + 1 < pages ? p + 1 : null, ...behind(cell) });
      }
      sheets.push({ front, back: layout.sides === 2 ? back : null });
    }
  }

  const cuts: Cut[] = [];
  if (layout.kind !== "booklet") {
    const inside = (x: number, end: number) => x > 0.05 && x < end - 0.05;
    for (let c = 0; c <= cols; c++) if (inside(left + c * page.w, w)) cuts.push({ across: false, at: left + c * page.w });
    for (let r = 0; r <= rows; r++) if (inside(top + r * page.h, h)) cuts.push({ across: true, at: top + r * page.h });
  }
  return { w, h, paper: paper.name, scale, page, sheets, cuts, flip: layout.kind !== "booklet" && layout.sides === 1 ? null : upright ? "long" : "short" };
}

/** Paper the same pages need when each one gets a side of its own. */
export const plainSheets = (pages: number, copies: number, plan: SheetPlan) => copies * (plan.flip ? Math.ceil(pages / 2) : pages);

/** The marks and the bleed are for a print shop's own sheets; here the pages touch. */
export const withoutBleed = (spec: DocSpec): DocSpec => (spec.print ? { ...spec, print: { ...spec.print, bleed: false, marks: false } } : spec);

export const LAYOUT_FILE: Record<PrintLayout["kind"], string> = { booklet: "booklet", two: "2-per-sheet", four: "4-per-sheet" };

/** Short ticks where the cuts meet the edge of the paper: x, y, width and height in inches. */
export const TICK_IN = 0.18;
export const ticks = (plan: SheetPlan) => plan.cuts.flatMap(({ across, at }) => (across ? [{ x: 0, y: at }, { x: plan.w - TICK_IN, y: at }] : [{ x: at, y: 0 }, { x: at, y: plan.h - TICK_IN }]).map((p) => ({ ...p, across })));
