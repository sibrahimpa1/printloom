import { Duplex, PDFDocument, PrintScaling, rgb, type PDFEmbeddedPage } from "pdf-lib";
import { TICK_IN, ticks, type SheetPlan, type Slot } from "../doc/impose";

const PT = 72;

/** Place finished pages on sheets: one PDF that every copy uses, or a way to open each copy's own. */
export async function imposePdf(plan: SheetPlan, title: string, source: Uint8Array | ((copy: number) => Promise<Uint8Array>)): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  out.setTitle(title);
  // Printers that listen then turn the paper the right way and don't shrink it.
  const prefs = out.catalog.getOrCreateViewerPreferences();
  prefs.setPrintScaling(PrintScaling.None);
  prefs.setDuplex(plan.flip === "short" ? Duplex.DuplexFlipShortEdge : plan.flip === "long" ? Duplex.DuplexFlipLongEdge : Duplex.Simplex);

  const copies = new Map<number, Promise<PDFEmbeddedPage[]>>();
  const embed = async (data: Uint8Array) => out.embedPages((await PDFDocument.load(data)).getPages());
  const pagesOf = (of: number) => {
    const copy = typeof source === "function" ? of : 0;
    if (!copies.has(copy)) copies.set(copy, typeof source === "function" ? source(copy).then(embed) : embed(source));
    return copies.get(copy)!;
  };
  const side = async (slots: Slot[], marks: boolean) => {
    const sheet = out.addPage([plan.w * PT, plan.h * PT]);
    for (const s of slots) {
      const page = s.page === null ? undefined : (await pagesOf(s.copy))[s.page];
      if (page) sheet.drawPage(page, { x: s.x * PT, y: (plan.h - s.y - plan.page.h) * PT, width: plan.page.w * PT, height: plan.page.h * PT });
    }
    if (marks) for (const t of ticks(plan)) for (const [thickness, color] of [[1.4, rgb(1, 1, 1)], [0.4, rgb(0, 0, 0)]] as const) {
      sheet.drawLine({ start: { x: t.x * PT, y: (plan.h - t.y) * PT }, end: { x: (t.x + (t.across ? TICK_IN : 0)) * PT, y: (plan.h - t.y - (t.across ? 0 : TICK_IN)) * PT }, thickness, color });
    }
  };
  for (const s of plan.sheets) {
    await side(s.front, true);
    if (s.back) await side(s.back, false);
  }
  return out.save();
}
