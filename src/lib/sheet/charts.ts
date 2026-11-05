import JSZip from "jszip";
import type { Chart, SheetSpec } from "./types";
import { absRange, parseRange } from "./types";
import type { CellValue } from "./evaluate";
import { seriesPalette } from "./palette";
export { seriesPalette };

/**
 * ExcelJS writes formulas, styles and validation but has no chart support.
 * This module post-processes the .xlsx zip and adds native DrawingML charts
 * (chartN.xml + drawingN.xml + relationships + content types), so the workbook
 * opens with real, editable charts in Excel, LibreOffice and Google Sheets.
 */

const NS_C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_XDR = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
const REL_CHART = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart";
const REL_DRAWING = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing";

const x = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");


function rangeValues(values: CellValue[][] | undefined, ref: string): CellValue[] {
  const { from, to } = parseRange(ref);
  const out: CellValue[] = [];
  for (let r = from.row; r <= to.row; r++) for (let c = from.col; c <= to.col; c++) out.push(values?.[r]?.[c] ?? null);
  return out;
}

function strCache(vals: CellValue[]) {
  return `<c:strCache><c:ptCount val="${vals.length}"/>${vals.map((v, i) => `<c:pt idx="${i}"><c:v>${x(String(v ?? ""))}</c:v></c:pt>`).join("")}</c:strCache>`;
}
function numCache(vals: CellValue[]) {
  return `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${vals.length}"/>${vals
    .map((v, i) => (typeof v === "number" ? `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>` : ""))
    .join("")}</c:numCache>`;
}

function titleXml(title: string) {
  return `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1300" b="1"/></a:pPr><a:r><a:rPr lang="en-US" sz="1300" b="1"><a:solidFill><a:srgbClr val="1F2937"/></a:solidFill></a:rPr><a:t>${x(title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>`;
}

const fill = (c: string) => `<c:spPr><a:solidFill><a:srgbClr val="${c}"/></a:solidFill></c:spPr>`;

export function chartXml(chart: Chart, sheetName: string, values: CellValue[][] | undefined, palette: string[]): string {
  const catRef = absRange(sheetName, chart.categories);
  const cats = rangeValues(values, chart.categories);
  const isPie = chart.type === "pie" || chart.type === "doughnut";
  const cat = `<c:cat><c:strRef><c:f>${x(catRef)}</c:f>${strCache(cats)}</c:strRef></c:cat>`;
  const sers = chart.series.map((s, i) => {
    const vals = rangeValues(values, s.ref);
    const head = `<c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${x(s.name)}</c:v></c:tx>`;
    const val = `<c:val><c:numRef><c:f>${x(absRange(sheetName, s.ref))}</c:f>${numCache(vals)}</c:numRef></c:val>`;
    if (isPie) {
      const dPts = cats.map((_, k) => `<c:dPt><c:idx val="${k}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${palette[k % palette.length]}"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:dPt>`).join("");
      const lbls = `<c:dLbls><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr><c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/><c:showLeaderLines val="0"/></c:dLbls>`;
      return `<c:ser>${head}${dPts}${lbls}${cat}${val}</c:ser>`;
    }
    if (chart.type === "line") {
      return `<c:ser>${head}<c:spPr><a:ln w="31750" cap="rnd"><a:solidFill><a:srgbClr val="${palette[i]}"/></a:solidFill><a:round/></a:ln></c:spPr><c:marker><c:symbol val="none"/></c:marker>${cat}${val}<c:smooth val="0"/></c:ser>`;
    }
    return `<c:ser>${head}${fill(palette[i])}<c:invertIfNegative val="0"/>${cat}${val}</c:ser>`;
  });

  let plot: string;
  const axIds = `<c:axId val="500100"/><c:axId val="500200"/>`;
  const gridColor = `<c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E5E7EB"/></a:solidFill></a:ln></c:spPr>`;
  const axText = `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900"><a:solidFill><a:srgbClr val="4B5563"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>`;
  const axes = (barDir: "col" | "bar" | "line") => {
    const catPos = barDir === "bar" ? "l" : "b";
    const valPos = barDir === "bar" ? "b" : "l";
    return `<c:catAx><c:axId val="500100"/><c:scaling><c:orientation val="${barDir === "bar" ? "maxMin" : "minMax"}"/></c:scaling><c:delete val="0"/><c:axPos val="${catPos}"/><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="D1D5DB"/></a:solidFill></a:ln></c:spPr>${axText}<c:crossAx val="500200"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`
      + `<c:valAx><c:axId val="500200"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${valPos}"/><c:majorGridlines>${gridColor}</c:majorGridlines><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${axText}<c:crossAx val="500100"/><c:crosses val="${barDir === "bar" ? "max" : "autoZero"}"/><c:crossBetween val="between"/></c:valAx>`;
  };
  switch (chart.type) {
    case "column":
    case "bar":
      plot = `<c:barChart><c:barDir val="${chart.type === "bar" ? "bar" : "col"}"/><c:grouping val="clustered"/><c:varyColors val="0"/>${sers.join("")}<c:gapWidth val="70"/><c:overlap val="-10"/>${axIds}</c:barChart>${axes(chart.type === "bar" ? "bar" : "col")}`;
      break;
    case "line":
      plot = `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${sers.join("")}<c:marker val="1"/>${axIds}</c:lineChart>${axes("line")}`;
      break;
    case "pie":
      plot = `<c:pieChart><c:varyColors val="1"/>${sers.join("")}<c:firstSliceAng val="0"/></c:pieChart>`;
      break;
    case "doughnut":
      plot = `<c:doughnutChart><c:varyColors val="1"/>${sers.join("")}<c:firstSliceAng val="0"/><c:holeSize val="58"/></c:doughnutChart>`;
      break;
  }
  const legend = isPie || chart.series.length > 1 ? `<c:legend><c:legendPos val="${isPie ? "r" : "b"}"/><c:overlay val="0"/>${axText}</c:legend>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="${NS_C}" xmlns:a="${NS_A}" xmlns:r="${NS_R}"><c:date1904 val="0"/><c:roundedCorners val="0"/><c:chart>${titleXml(chart.title)}<c:plotArea><c:layout/>${plot}</c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="E5E7EB"/></a:solidFill></a:ln></c:spPr></c:chartSpace>`;
}

function drawingXml(charts: { chart: Chart; relId: string }[]): string {
  const anchors = charts.map(({ chart, relId }, i) => {
    const a = chart.anchor;
    return `<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${a.col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${a.row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${a.col + a.cols}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${a.row + a.rows}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="${x(chart.title)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${NS_C}"><c:chart xmlns:c="${NS_C}" xmlns:r="${NS_R}" r:id="${relId}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="${NS_XDR}" xmlns:a="${NS_A}">${anchors.join("")}</xdr:wsDr>`;
}

function relsXml(rels: { id: string; type: string; target: string }[]): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${r.target}"/>`).join("")}</Relationships>`;
}

/** Elements that must come after <drawing> in CT_Worksheet. */
const AFTER_DRAWING = ["<legacyDrawing", "<legacyDrawingHF", "<drawingHF", "<picture", "<oleObjects", "<controls", "<webPublishItems", "<tableParts", "<extLst"];

export async function injectCharts(xlsx: Buffer, spec: SheetSpec, values: Record<string, CellValue[][]>): Promise<Buffer> {
  if (!spec.sheets.some((s) => s.charts.length)) return xlsx;
  const zip = await JSZip.loadAsync(xlsx);
  const palette = seriesPalette(spec.theme);
  let ct = await zip.file("[Content_Types].xml")!.async("string");
  let chartNo = 0;
  let drawingNo = 0;

  for (let si = 0; si < spec.sheets.length; si++) {
    const sheet = spec.sheets[si];
    if (!sheet.charts.length) continue;
    drawingNo++;
    const sheetPath = `xl/worksheets/sheet${si + 1}.xml`;
    const relsPath = `xl/worksheets/_rels/sheet${si + 1}.xml.rels`;
    const drawingRels: { id: string; type: string; target: string }[] = [];
    const entries: { chart: Chart; relId: string }[] = [];
    for (const chart of sheet.charts) {
      chartNo++;
      const relId = `rId${entries.length + 1}`;
      zip.file(`xl/charts/chart${chartNo}.xml`, chartXml(chart, sheet.name, values[sheet.name], palette));
      ct = ct.replace("</Types>", `<Override PartName="/xl/charts/chart${chartNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>`);
      drawingRels.push({ id: relId, type: REL_CHART, target: `../charts/chart${chartNo}.xml` });
      entries.push({ chart, relId });
    }
    zip.file(`xl/drawings/drawing${drawingNo}.xml`, drawingXml(entries));
    zip.file(`xl/drawings/_rels/drawing${drawingNo}.xml.rels`, relsXml(drawingRels));
    ct = ct.replace("</Types>", `<Override PartName="/xl/drawings/drawing${drawingNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`);

    // Sheet → drawing relationship (merge with any existing sheet rels).
    const existing = zip.file(relsPath) ? await zip.file(relsPath)!.async("string") : null;
    const drawingRelId = "rIdPlDrawing1";
    const rel = `<Relationship Id="${drawingRelId}" Type="${REL_DRAWING}" Target="../drawings/drawing${drawingNo}.xml"/>`;
    zip.file(relsPath, existing ? existing.replace("</Relationships>", `${rel}</Relationships>`) : relsXml([{ id: drawingRelId, type: REL_DRAWING, target: `../drawings/drawing${drawingNo}.xml` }]));

    let sx = await zip.file(sheetPath)!.async("string");
    if (!/xmlns:r=/.test(sx.slice(0, 600))) sx = sx.replace("<worksheet ", `<worksheet xmlns:r="${NS_R}" `);
    const tag = `<drawing r:id="${drawingRelId}"/>`;
    const idx = AFTER_DRAWING.map((t) => sx.indexOf(t)).filter((i) => i >= 0).sort((a, b) => a - b)[0];
    sx = idx !== undefined ? sx.slice(0, idx) + tag + sx.slice(idx) : sx.replace("</worksheet>", `${tag}</worksheet>`);
    zip.file(sheetPath, sx);
  }
  zip.file("[Content_Types].xml", ct);
  return Buffer.from(await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
}
