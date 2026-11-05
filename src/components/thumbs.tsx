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
    <div className="relative overflow-hidden rounded-md bg-white shadow-[0_8px_24px_-12px_rgba(23,23,43,.35)] ring-1 ring-black/5" style={{ width, height: h * scale }}>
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

/** Mini rendering of the first sheet (computed values) for cards. */
export function SheetThumb({ spec, width = 220 }: { spec: SheetSpec; width?: number }) {
  const sheet = spec.sheets[0];
  const values = evaluateSpec(spec).values[sheet.name];
  const rows = sheet.rows.slice(0, 16);
  const cols = Math.min(6, sheet.colWidths.length);
  return (
    <div className="overflow-hidden rounded-md bg-white shadow-[0_8px_24px_-12px_rgba(23,23,43,.35)] ring-1 ring-black/5" style={{ width, height: width * 1.05 }}>
      <div className="flex gap-1 border-b border-line bg-[#f6f5f2] px-2 py-1">
        {spec.sheets.map((s, i) => <span key={s.name} className={`rounded px-1.5 text-[7px] font-semibold ${i ? "text-muted" : "bg-white text-ink"}`}>{s.name}</span>)}
      </div>
      <table className="w-full table-fixed border-collapse text-[7px] leading-[11px]">
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri}>
              {r.slice(0, cols).map((c, ci) => {
                const style = c?.s;
                const bg = style === "header" ? spec.theme.primary : style === "total" || style === "kpi" || style === "kpiLabel" ? spec.theme.surface : style === "input" ? "#fbfbf9" : undefined;
                return (
                  <td key={ci} className="truncate border-b border-r border-[#f0eee9] px-1" style={{ background: bg, color: style === "header" ? "#fff" : style === "title" ? spec.theme.primary : undefined, fontWeight: style && ["header", "title", "total", "kpi", "label"].includes(style) ? 700 : 400, fontSize: style === "title" ? 10 : style === "kpi" ? 9 : undefined }}>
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
