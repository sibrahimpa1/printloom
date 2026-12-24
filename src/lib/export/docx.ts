import {
  AlignmentType, BorderStyle, Document, HeadingLevel, ImageRun, Packer, Paragraph, ShadingType,
  Table, TableCell, TableRow, TextRun, WidthType, Footer, PageNumber, LevelFormat, VerticalAlign, type ISectionOptions,
} from "docx";
import type { Block, DocSpec, Page } from "../doc/types";
import { MARGINS, PAGE_SIZES, calendarMatrix, weekdayLabels } from "../doc/render-html";
import { withSamples } from "../doc/text";
import { contrast } from "../doc/color";
import { sniffImage } from "../image";

/**
 * Word export. DOCX is a flowing format, so we map each DocSpec page to a
 * section of native Word objects (headings, numbered lists, real tables,
 * shaded callouts) styled from the theme — editable in Word or Google Docs.
 */

const hex = (c: string) => c.replace("#", "").slice(0, 6).toUpperCase();
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const NONE = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };

/** **bold** / *italic* → TextRuns */
function runs(text: string, base: { color?: string; size?: number; font?: string; bold?: boolean; italics?: boolean } = {}): TextRun[] {
  const out: TextRun[] = [];
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g).filter(Boolean);
  for (const part of parts) {
    const lines = (s: string, extra: object) => s.split("\n").forEach((l, i) => out.push(new TextRun({ text: l, break: i > 0 ? 1 : undefined, ...base, ...extra })));
    if (part.startsWith("**")) lines(part.slice(2, -2), { bold: true });
    else if (part.startsWith("*")) lines(part.slice(1, -1), { italics: true });
    else lines(part, {});
  }
  return out;
}

/** Reads an uploaded image, or says that this customer may not have it. */
export type ReadImage = (assetId: string) => Promise<{ mime: string; data: Uint8Array } | null>;

export async function renderDocx(source: DocSpec, readImage?: ReadImage): Promise<Uint8Array> {
  const spec = withSamples(source);
  const th = spec.theme;
  const pal = th.palette;
  // Word can't draw dark page backgrounds reliably; keep text readable on white.
  const darkBg = contrast(pal.background, "#ffffff") > 4.5;
  const text = darkBg ? "222222" : hex(pal.text);
  const primary = darkBg ? "1E2A3A" : hex(pal.primary);
  const secondary = darkBg ? "5B6B7F" : hex(pal.secondary);
  const accent = hex(pal.accent);
  const surface = darkBg ? "F5EFE3" : hex(pal.surface);
  const body = { font: th.bodyFont, color: text, size: th.baseSize * 2 };
  const thin = { style: BorderStyle.SINGLE, size: 4, color: "D1D5DB" };

  const page = PAGE_SIZES[th.pageSize];
  const across = Math.round((page.w - 2 * MARGINS[th.margins]) * 96);
  let lists = 0; // every numbered list counts for itself

  async function blockToChildren(b: Block, centered: boolean, width: number): Promise<(Paragraph | Table)[]> {
    const align = centered ? AlignmentType.CENTER : undefined;
    switch (b.type) {
      case "heading":
        return [new Paragraph({
          heading: [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3][b.level - 1],
          alignment: align,
          spacing: { before: b.level === 1 ? 120 : 200, after: 120 },
          children: runs(b.text, { font: th.headingFont, color: b.level === 3 ? secondary : primary, size: Math.round(th.baseSize * [2.6, 1.7, 1.25][b.level - 1] * 2), bold: true }),
        })];
      case "paragraph":
        return [new Paragraph({ alignment: centered ? AlignmentType.CENTER : b.align === "right" ? AlignmentType.RIGHT : b.align === "center" ? AlignmentType.CENTER : undefined, spacing: { after: 140, line: 300 }, children: runs(b.text, { ...body, color: centered ? secondary : text }) })];
      case "list":
        lists++;
        return b.items.map((it) => new Paragraph({ numbering: { reference: b.ordered ? "pl-numbers" : "pl-bullets", level: 0, instance: b.ordered ? lists : 0 }, spacing: { after: 60 }, children: runs(it, body) }));
      case "checklist":
        return b.items.map((it) => new Paragraph({ spacing: { after: 80 }, children: [new TextRun({ text: "☐  ", ...body, color: secondary }), ...runs(it, body)] }));
      case "quote":
        return [
          new Paragraph({ alignment: align, indent: centered ? undefined : { left: 360 }, border: centered ? undefined : { left: { style: BorderStyle.SINGLE, size: 24, color: accent, space: 12 } }, shading: centered ? undefined : { type: ShadingType.CLEAR, fill: surface, color: "auto" }, spacing: { before: 120, after: b.attribution ? 0 : 160 }, children: runs(b.text, { font: th.headingFont, size: Math.round(th.baseSize * 2.5), italics: true, color: primary }) }),
          ...(b.attribution ? [new Paragraph({ alignment: align, indent: centered ? undefined : { left: 360 }, spacing: { after: 160 }, children: [new TextRun({ text: `— ${b.attribution}`, ...body, color: secondary, size: 18 })] })] : []),
        ];
      case "callout":
        return [new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: { top: { style: BorderStyle.SINGLE, size: 6, color: accent }, bottom: { style: BorderStyle.SINGLE, size: 6, color: accent }, left: { style: BorderStyle.SINGLE, size: 6, color: accent }, right: { style: BorderStyle.SINGLE, size: 6, color: accent }, insideHorizontal: NONE, insideVertical: NONE },
          rows: [new TableRow({ children: [new TableCell({
            shading: { type: ShadingType.CLEAR, fill: b.tone === "warning" ? "FFF4E5" : surface, color: "auto" },
            margins: { top: 120, bottom: 120, left: 200, right: 200 },
            children: [
              ...(b.title ? [new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: b.title, bold: true, font: th.headingFont, color: primary, size: th.baseSize * 2 })] })] : []),
              new Paragraph({ children: runs(b.text, body) }),
            ],
          })] })],
        }), new Paragraph({ text: "" })];
      case "table":
        return [new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: { top: thin, bottom: thin, left: thin, right: thin, insideHorizontal: thin, insideVertical: thin },
          rows: [
            new TableRow({ tableHeader: true, children: b.columns.map((c) => new TableCell({ shading: { type: ShadingType.CLEAR, fill: primary, color: "auto" }, margins: { top: 80, bottom: 80, left: 100, right: 100 }, children: [new Paragraph({ children: [new TextRun({ text: c, bold: true, color: "FFFFFF", font: th.bodyFont, size: th.baseSize * 2 - 2 })] })] })) }),
            ...b.rows.map((r, ri) => new TableRow({ height: { value: 400, rule: "atLeast" }, children: b.columns.map((_, i) => new TableCell({ shading: ri % 2 ? { type: ShadingType.CLEAR, fill: surface, color: "auto" } : undefined, margins: { top: 60, bottom: 60, left: 100, right: 100 }, children: [new Paragraph({ children: runs(r[i] ?? "", { ...body, size: th.baseSize * 2 - 2 }) })] })) })),
          ],
        }), new Paragraph({ text: "" })];
      case "lines":
      case "prompt": {
        const label = b.type === "lines" ? b.label : b.question;
        const count = b.type === "lines" ? b.count : b.lines;
        return [
          ...(label ? [new Paragraph({ spacing: { before: 120 }, children: runs(label, { ...body, bold: true, color: b.type === "prompt" ? primary : secondary }) })] : []),
          // Word merges consecutive paragraphs with identical borders into one box,
          // so writing lines are rows of a borderless table with ruled bottoms.
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: { top: NONE, left: NONE, right: NONE, insideVertical: NONE, bottom: { style: BorderStyle.SINGLE, size: 4, color: "9CA3AF" }, insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: "9CA3AF" } },
            rows: Array.from({ length: count }, () => new TableRow({ height: { value: 440, rule: "exact" }, children: [new TableCell({ children: [new Paragraph("")] })] })),
          }),
          new Paragraph({ text: "" }),
        ];
      }
      case "tracker":
        return [
          ...(b.title ? [new Paragraph({ spacing: { before: 120, after: 80 }, children: [new TextRun({ text: b.title, bold: true, color: secondary, font: th.bodyFont })] })] : []),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: { top: NONE, bottom: thin, left: NONE, right: NONE, insideHorizontal: thin, insideVertical: NONE },
            rows: [
              new TableRow({ children: [new TableCell({ width: { size: 30, type: WidthType.PERCENTAGE }, children: [new Paragraph("")] }), ...b.columns.map((c) => new TableCell({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: c, size: 14, bold: true, color: secondary })] })] }))] }),
              ...b.rows.map((r) => new TableRow({ children: [new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: r, size: 18, font: th.bodyFont, color: text })] })] }), ...b.columns.map(() => new TableCell({ verticalAlign: VerticalAlign.CENTER, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "○", color: accent, size: 20 })] })] }))] })),
            ],
          }),
          new Paragraph({ text: "" }),
        ];
      case "calendar": {
        const ws = b.weekStart ?? "mon";
        const weeks = calendarMatrix(b.year, b.month, ws);
        return [
          new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: MONTHS[b.month - 1], bold: true, font: th.headingFont, color: primary, size: Math.round(th.baseSize * 4.8) }), new TextRun({ text: `   ${b.year}`, bold: true, color: accent, size: Math.round(th.baseSize * 2.6) })] }),
          ...(b.note ? [new Paragraph({ spacing: { after: 120 }, children: runs(b.note, { ...body, italics: true, color: secondary }) })] : []),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: { top: thin, bottom: thin, left: thin, right: thin, insideHorizontal: thin, insideVertical: thin },
            rows: [
              new TableRow({ children: weekdayLabels(ws).map((d) => new TableCell({ shading: { type: ShadingType.CLEAR, fill: surface, color: "auto" }, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: d.toUpperCase(), bold: true, size: 16, color: secondary })] })] })) }),
              ...weeks.map((w) => new TableRow({ height: { value: Math.round(8500 / weeks.length), rule: "exact" }, children: w.map((d) => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: d ? String(d) : "", bold: true, size: 18, color: primary })] })] })) })),
            ],
          }),
        ];
      }
      case "image": {
        if (!b.assetId || !readImage) return [];
        const a = await readImage(b.assetId);
        if (!a) return [];
        const type = a.mime === "image/png" ? "png" : a.mime === "image/gif" ? "gif" : a.mime === "image/jpeg" ? "jpg" : null;
        // The document library writes PNG, JPG and GIF. Anything else leaves a line to put the picture in.
        if (!type) return [new Paragraph({ alignment: AlignmentType.CENTER, border: { top: thin, bottom: thin, left: thin, right: thin }, spacing: { before: 120, after: 120 }, children: [new TextRun({ text: `Add the picture here${b.caption ? `: ${b.caption}` : ""}`, ...body, color: "6B7280", italics: true })] })];
        // As large as fits the block's box, never stretched.
        const real = sniffImage(a.data), box = { w: (width * (b.widthPct ?? 100)) / 100, h: b.height };
        const k = real?.width && real.height ? Math.min(box.w / real.width, box.h / real.height) : 0;
        const size = k ? { width: Math.max(1, Math.round(real!.width! * k)), height: Math.max(1, Math.round(real!.height! * k)) } : { width: Math.round(box.w), height: box.h };
        return [
          new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type, data: a.data, transformation: size })] }),
          ...(b.caption ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: b.caption, size: 16, color: "6B7280" })] })] : []),
        ];
      }
      case "divider":
        return [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 120 }, children: [new TextRun({ text: "◆", color: accent, size: 16 })] })];
      case "spacer":
        return [new Paragraph({ spacing: { after: b.size * 15 }, children: [] })];
    }
  }

  async function pageChildren(page: Page): Promise<(Paragraph | Table)[]> {
    const centered = page.layout === "cover" || page.layout === "centered";
    const out: (Paragraph | Table)[] = [];
    if (centered) out.push(new Paragraph({ spacing: { before: 2400 }, children: [] }));
    for (const b of page.blocks) out.push(...(await blockToChildren(b, centered, page.layout === "two-column" ? Math.floor(across / 2) - 17 : across)));
    return out;
  }

  const size = th.pageSize === "a4" ? { width: 11906, height: 16838 } : { width: 12240, height: 15840 };
  const margin = { narrow: 720, normal: 1080, wide: 1440 }[th.margins];
  const sections: ISectionOptions[] = [];
  for (const page of spec.pages) {
    const centered = page.layout === "cover" || page.layout === "centered";
    sections.push({
      properties: { page: { size, margin: { top: margin, bottom: margin, left: margin, right: margin } }, column: page.layout === "two-column" ? { count: 2, space: 500 } : undefined },
      // Word repeats the previous page's footer unless a page has its own.
      footers: centered ? { default: new Footer({ children: [new Paragraph("")] }) } : { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `${spec.title}  ·  `, size: 14, color: "9CA3AF" }), new TextRun({ children: [PageNumber.CURRENT], size: 14, color: "9CA3AF" })] })] }) },
      children: await pageChildren(page),
    });
  }

  const doc = new Document({
    creator: "Printloom",
    title: spec.title,
    description: spec.subtitle,
    styles: { default: { document: { run: { font: th.bodyFont, size: th.baseSize * 2, color: text } } } },
    numbering: {
      config: [
        { reference: "pl-bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 260 } }, run: { color: accent } } }] },
        { reference: "pl-numbers", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 300 } }, run: { color: accent, bold: true } } }] },
      ],
    },
    sections,
  });
  return new Uint8Array(await Packer.toArrayBuffer(doc));
}
