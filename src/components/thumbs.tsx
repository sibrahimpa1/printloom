import { renderDocHtml, PAGE_SIZES } from "@/lib/doc/render-html";
import type { DocSpec } from "@/lib/doc/types";
import type { SheetSpec } from "@/lib/sheet/types";
import { evaluateSpec } from "@/lib/sheet/evaluate";
import { currencyFormat } from "@/lib/sheet/blueprints/common";

/** Live thumbnail of a document page: the real renderer in a scaled, inert iframe. */
export function DocThumb({ spec, page = 0, width = 220 }: { spec: DocSpec; page?: number; width?: number }) {
  const size = PAGE_SIZES[spec.theme.pageSize];
  const w = size.w * 96;
  const h = size.h * 96;
  const scale = width / w;
  const html = renderDocHtml(spec, { mode: "thumb", pages: [Math.min(page, spec.pages.length - 1)] });
  return (
    <div className="sheet relative overflow-hidden" aria-hidden style={{ width, height: h * scale }}>
      <iframe title="Preview" srcDoc={html} tabIndex={-1} loading="lazy" sandbox="" className="pointer-events-none absolute left-0 top-0 origin-top-left border-0" style={{ width: w, height: h, transform: `scale(${scale})` }} />
    </div>
  );
}

function fmt(v: unknown, f: string | undefined, currency: string): string {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "number") {
    if (f === "currency") return (currencyFormat(currency).includes('"$"') ? "$" : "") + v.toLocaleString("en-US", { maximumFractionDigits: 0 });
    if (f === "percent") return `${Math.round(v * 100)}%`;
    if (f === "date") return new Date(Date.UTC(1899, 11, 30) + v * 86400000).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return v.toLocaleString("en-US", { maximumFractionDigits: 1 });
  }
  return String(v);
}

/** Picture of the first sheet (computed values) for the product list. The tiny type is a picture, not text to read. */
export function SheetThumb({ spec, width = 220 }: { spec: SheetSpec; width?: number }) {
  const sheet = spec.sheets[0];
  const values = evaluateSpec(spec).values[sheet.name];
  const rows = sheet.rows.slice(0, 16);
  const filled = Math.max(...rows.map((r) => r.reduce((n, c, i) => (c ? i + 1 : n), 0)), 1);
  const cols = Math.min(5, filled, sheet.colWidths.length);
  const widths = sheet.colWidths.slice(0, cols).map((w) => Math.max(8, Math.min(w, 20)));
  const total = widths.reduce((a, b) => a + b, 0);
  return (
    <div className="sheet overflow-hidden" aria-hidden style={{ width, height: width * 1.05 }}>
      <div className="flex gap-1 overflow-hidden border-b border-line bg-brand-50 px-2 py-1">
        {spec.sheets.map((s, i) => <span key={s.name} className={`whitespace-nowrap rounded-sm px-1.5 text-[7px] font-semibold ${i ? "text-muted" : "bg-brand text-white"}`}>{s.name}</span>)}
      </div>
      <table className="w-full table-fixed border-collapse text-[7px] leading-[11px]">
        <colgroup>{widths.map((w, i) => <col key={i} style={{ width: `${(w / total) * 100}%` }} />)}</colgroup>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri}>
              {r.slice(0, cols).map((c, ci) => {
                const style = c?.s;
                const bg = style === "header" ? spec.theme.primary : style === "total" || style === "kpi" || style === "kpiLabel" ? spec.theme.surface : style === "input" ? "#fbfbf9" : undefined;
                return (
                  <td key={ci} className={`${style === "title" ? "whitespace-nowrap" : "truncate"} border-b border-r border-[#ebe5f7] px-1`} style={{ background: bg, color: style === "header" ? "#fff" : style === "title" ? spec.theme.primary : undefined, fontWeight: style && ["header", "title", "total", "kpi", "label"].includes(style) ? 700 : 400, fontSize: style === "title" ? 10 : style === "kpi" ? 9 : undefined }}>
                    {c ? fmt(values[ri]?.[ci], c.fmt, spec.currency) : ""}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
