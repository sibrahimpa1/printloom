"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Plus } from "lucide-react";
import type { Cell, Chart, Sheet, SheetSpec } from "@/lib/sheet/types";
import { addr, colName, parseRange } from "@/lib/sheet/types";
import { evaluateSpec, isErrorValue, type CellValue } from "@/lib/sheet/evaluate";
import { useProjectState } from "./use-project-state";
import { EditorToolbar, type Capabilities } from "./toolbar";
import { seriesPalette } from "@/lib/sheet/palette";

const SYMBOL: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", CAD: "CA$", AUD: "A$", BAM: "KM ", CHF: "CHF ", JPY: "¥", INR: "₹" };

function display(v: CellValue, cell: Cell | null, currency: string): string {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "number" && cell) {
    switch (cell.fmt) {
      case "currency": return `${v < 0 ? "-" : ""}${SYMBOL[currency] ?? ""}${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      case "percent": return `${(v * 100).toFixed(1)}%`;
      case "integer": return Math.round(v).toLocaleString("en-US");
      case "plain": return String(Math.round(v));
      case "date": return new Date(Date.UTC(1899, 11, 30) + v * 86400000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
      default: return v.toLocaleString("en-US", { maximumFractionDigits: 2 });
    }
  }
  return String(v);
}

function inRange(ref: string, col: number, row: number) {
  const { from, to } = parseRange(ref);
  return col >= from.col && col <= to.col && row >= from.row && row <= to.row;
}

interface EditorState { sheet?: number; cell?: string }

export function SheetEditor({ projectId, initial, version, editorState, caps }: { projectId: string; initial: SheetSpec; version: number; editorState: EditorState | null; caps: Capabilities }) {
  const { spec, setSpec, status, undo, redo, canUndo, canRedo, save, saveEditorState } = useProjectState<SheetSpec>(projectId, initial, version);
  const [si, setSi] = useState(Math.min(editorState?.sheet ?? 0, initial.sheets.length - 1));
  const [sel, setSel] = useState<{ col: number; row: number }>(() => {
    try { return editorState?.cell ? parseRange(editorState.cell).from : { col: 0, row: 0 }; } catch { return { col: 0, row: 0 }; }
  });
  const [draft, setDraft] = useState<string | null>(null);
  const deferred = useDeferredValue(spec);
  const values = useMemo(() => evaluateSpec(deferred).values, [deferred]);
  const sheet = spec.sheets[si];
  const cell = sheet.rows[sel.row]?.[sel.col] ?? null;
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => saveEditorState({ sheet: si, cell: addr(sel.col, sel.row) }), 800);
    return () => clearTimeout(t);
  }, [si, sel, saveEditorState]);

  const raw = cell?.f ? `=${cell.f}` : cell?.v === null || cell?.v === undefined ? "" : String(cell.v);
  const listFor = (col: number, row: number) => sheet.validations.find((v) => v.kind === "list" && inRange(v.ref, col, row));

  const updateSheet = (fn: (s: Sheet) => Sheet) => setSpec((sp) => ({ ...sp, sheets: sp.sheets.map((s, i) => (i === si ? fn(s) : s)) }));

  const writeCell = (col: number, row: number, text: string) => {
    updateSheet((s) => {
      const rows = s.rows.map((r) => r.slice());
      while (rows.length <= row) rows.push(Array(s.colWidths.length).fill(null));
      while (rows[row].length <= col) rows[row].push(null);
      const prev = rows[row][col] ?? { s: "input" as const };
      let next: Cell;
      if (text.startsWith("=")) next = { ...prev, f: text.slice(1).trim(), v: undefined };
      else {
        const t = text.trim();
        const num = t !== "" && !Number.isNaN(Number(t.replace(/[,$€£%]/g, ""))) ? Number(t.replace(/[,$€£%]/g, "")) / (t.endsWith("%") ? 100 : 1) : null;
        next = { ...prev, f: undefined, v: t === "" ? null : num !== null && prev.fmt !== "text" ? num : t };
      }
      rows[row][col] = next;
      return { ...s, rows };
    });
  };

  const commit = () => {
    if (draft !== null && draft !== raw) writeCell(sel.col, sel.row, draft);
    setDraft(null);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === "INPUT" || (e.target as HTMLElement).tagName === "SELECT") return;
    const maxR = sheet.rows.length - 1;
    const maxC = sheet.colWidths.length - 1;
    const go = (dc: number, dr: number) => { e.preventDefault(); setSel((s) => ({ col: Math.max(0, Math.min(maxC, s.col + dc)), row: Math.max(0, Math.min(maxR, s.row + dr)) })); };
    if (e.key === "ArrowDown") go(0, 1);
    else if (e.key === "ArrowUp") go(0, -1);
    else if (e.key === "ArrowLeft") go(-1, 0);
    else if (e.key === "ArrowRight" || e.key === "Tab") go(1, 0);
    else if (e.key === "Enter") { e.preventDefault(); setDraft(raw); setTimeout(() => document.getElementById("pl-cell-input")?.focus(), 0); }
    else if (e.key === "Backspace" || e.key === "Delete") { e.preventDefault(); if (!cell?.f || confirm("Delete this formula?")) writeCell(sel.col, sel.row, ""); }
    else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
      // Start typing straight into the cell: clear and focus the formula bar synchronously,
      // so this keystroke (and any fast follow-ups) land in the input.
      const input = document.getElementById("pl-cell-input") as HTMLInputElement | null;
      if (input) input.value = "";
      setDraft("");
      input?.focus();
    }
  };

  const vals = values[sheet.name] ?? [];
  const cellValue = vals[sel.row]?.[sel.col] ?? null;
  const list = listFor(sel.col, sel.row);
  const listOptions = list?.list ?? (list?.listRef ? resolveList(list.listRef, spec, values) : []);

  return (
    <div className="flex h-screen flex-col bg-[#f1eee8]">
      <EditorToolbar projectId={projectId} title={spec.title} onTitle={(t) => setSpec((s) => ({ ...s, title: t }))} status={status} undo={undo} redo={redo} canUndo={canUndo} canRedo={canRedo} kind="spreadsheet" caps={caps} beforeExport={() => save()} />
      {/* Formula bar */}
      <div className="flex items-center gap-2 border-b border-line bg-white px-3 py-2">
        <span className="w-14 rounded-md bg-[#f6f3ee] px-2 py-1 text-center font-mono text-xs font-semibold" data-testid="cell-address">{addr(sel.col, sel.row)}</span>
        <span className="font-serif text-sm italic text-muted">fx</span>
        <input
          id="pl-cell-input"
          className="input flex-1 font-mono text-[13px]"
          value={draft ?? raw}
          placeholder="Type a value, or a formula starting with ="
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") { commit(); setSel((s) => ({ ...s, row: Math.min(sheet.rows.length - 1, s.row + 1) })); gridRef.current?.focus(); }
            if (e.key === "Escape") { setDraft(null); gridRef.current?.focus(); }
          }}
          data-testid="formula-bar"
        />
        {listOptions.length > 0 && (
          <select className="input w-44" value={typeof cellValue === "string" ? cellValue : ""} onChange={(e) => writeCell(sel.col, sel.row, e.target.value)}>
            <option value="">— choose —</option>
            {listOptions.map((o) => <option key={o}>{o}</option>)}
          </select>
        )}
        <select className="input w-32" value={cell?.fmt ?? "text"} onChange={(e) => updateSheet((s) => ({ ...s, rows: s.rows.map((r, ri) => r.map((c, ci) => (ri === sel.row && ci === sel.col ? { ...(c ?? {}), fmt: e.target.value as Cell["fmt"] } : c))) }))} aria-label="Number format">
          {["text", "number", "integer", "currency", "percent", "date"].map((f) => <option key={f} value={f}>{f[0].toUpperCase() + f.slice(1)}</option>)}
        </select>
        <select className="input w-32" value={cell?.s ?? ""} onChange={(e) => updateSheet((s) => ({ ...s, rows: s.rows.map((r, ri) => r.map((c, ci) => (ri === sel.row && ci === sel.col ? { ...(c ?? {}), s: (e.target.value || undefined) as Cell["s"] } : c))) }))} aria-label="Cell style">
          <option value="">Plain</option>
          {["input", "label", "header", "calc", "total", "title", "section", "note", "kpi", "kpiLabel"].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="flex min-h-0 flex-1">
        <div ref={gridRef} tabIndex={0} onKeyDown={onKey} className="min-w-0 flex-1 overflow-auto bg-white outline-none" data-testid="sheet-grid">
          <table className="border-separate border-spacing-0 text-[12.5px]">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="sticky left-0 z-20 w-10 border-b border-r border-line bg-[#f6f3ee]" />
                {sheet.colWidths.map((w, c) => <th key={c} className={`border-b border-r border-line bg-[#f6f3ee] px-1 py-1 text-[11px] font-semibold ${c === sel.col ? "text-brand" : "text-muted"}`} style={{ minWidth: Math.max(36, w * 7.2), maxWidth: Math.max(36, w * 7.2) }}>{colName(c)}</th>)}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map((r, ri) => (
                <tr key={ri}>
                  <td className={`sticky left-0 z-[5] border-b border-r border-line bg-[#f6f3ee] px-1 text-center text-[11px] font-semibold ${ri === sel.row ? "text-brand" : "text-muted"}`}>{ri + 1}</td>
                  {sheet.colWidths.map((w, ci) => {
                    const c = r[ci] ?? null;
                    const v = vals[ri]?.[ci] ?? null;
                    const s = c?.s;
                    const selected = ri === sel.row && ci === sel.col;
                    const err = isErrorValue(v);
                    const style: React.CSSProperties = { minWidth: Math.max(36, w * 7.2), maxWidth: Math.max(36, w * 7.2) };
                    if (s === "header") Object.assign(style, { background: spec.theme.primary, color: "#fff", fontWeight: 700, textAlign: "center" });
                    if (s === "title") Object.assign(style, { color: spec.theme.primary, fontWeight: 700, fontSize: 18 });
                    if (s === "section") Object.assign(style, { color: spec.theme.primary, fontWeight: 700 });
                    if (s === "total") Object.assign(style, { background: spec.theme.surface, fontWeight: 700, borderTop: `2px solid ${spec.theme.primary}` });
                    if (s === "kpi") Object.assign(style, { color: spec.theme.primary, fontWeight: 700, fontSize: 16, background: `${spec.theme.accent}22` });
                    if (s === "kpiLabel") Object.assign(style, { color: "#6b7280", fontSize: 10, fontWeight: 700, background: `${spec.theme.accent}22` });
                    if (s === "input") Object.assign(style, { color: "#1d4ed8", background: `${spec.theme.surface}88` });
                    if (s === "label") Object.assign(style, { fontWeight: 600 });
                    if (s === "note" || s === "subtitle") Object.assign(style, { color: "#6b7280", fontStyle: "italic" });
                    if (typeof v === "number" && v < 0) style.color = "#dc2626";
                    const isNum = typeof v === "number";
                    return (
                      <td
                        key={ci}
                        onClick={() => { commit(); setSel({ col: ci, row: ri }); }}
                        onDoubleClick={() => { setSel({ col: ci, row: ri }); setDraft(c?.f ? `=${c.f}` : c?.v == null ? "" : String(c.v)); setTimeout(() => document.getElementById("pl-cell-input")?.focus(), 0); }}
                        title={c?.f ? `=${c.f}` : undefined}
                        className={`h-7 truncate whitespace-nowrap border-b border-r border-[#efece6] px-1.5 ${isNum ? "text-right tabular-nums" : ""} ${selected ? "outline outline-2 -outline-offset-2 outline-brand" : ""} ${err ? "text-[#dc2626]" : ""}`}
                        style={style}
                      >
                        {display(v, c, spec.currency)}
                        {c?.f && !s?.startsWith("kpi") && s !== "header" && <span className="ml-0.5 align-super text-[8px] text-mint">ƒ</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <button className="btn btn-ghost btn-sm m-2" onClick={() => updateSheet((s) => ({ ...s, rows: [...s.rows, Array(s.colWidths.length).fill(null)] }))}><Plus size={14} /> Add row</button>
        </div>

        <aside className="hidden w-80 shrink-0 flex-col overflow-y-auto border-l border-line bg-[#faf8f4] p-4 xl:flex">
          <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted"><BarChart3 size={14} /> Charts on this sheet</p>
          {sheet.charts.length ? sheet.charts.map((ch, i) => <MiniChart key={i} chart={ch} values={vals} palette={seriesPalette(spec.theme)} />) : <p className="text-sm text-muted">No charts on this sheet.</p>}
          <p className="mt-2 text-[11px] text-muted">Charts are exported as native, editable Excel charts and update when you change the data.</p>
          <div className="mt-6 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Workbook style</p>
            <div className="grid grid-cols-3 gap-2">
              {(["primary", "accent", "surface"] as const).map((k) => (
                <label key={k} className="flex flex-col items-center gap-1 rounded-lg border border-line bg-white p-2 text-[11px] capitalize">
                  <input type="color" value={spec.theme[k]} onChange={(e) => setSpec((s) => ({ ...s, theme: { ...s.theme, [k]: e.target.value } }))} className="size-7 cursor-pointer border-0 bg-transparent p-0" />{k}
                </label>
              ))}
            </div>
            <label className="label">Currency
              <select className="input mt-1" value={spec.currency} onChange={(e) => setSpec((s) => ({ ...s, currency: e.target.value }))}>{Object.keys(SYMBOL).map((c) => <option key={c}>{c}</option>)}</select>
            </label>
            <p className="text-[11px] text-muted">Blue cells are inputs. Cells marked <span className="text-mint">ƒ</span> are formulas — select one to see or edit it in the bar above.</p>
          </div>
        </aside>
      </div>

      <div className="flex gap-1 border-t border-line bg-[#f6f3ee] px-2 py-1">
        {spec.sheets.map((s, i) => (
          <button key={s.name} onClick={() => { commit(); setSi(i); setSel({ col: 0, row: 0 }); }} className={`rounded-md px-3 py-1 text-xs font-semibold ${i === si ? "bg-white text-ink shadow-sm" : "text-muted hover:bg-white/60"}`} style={i === si ? { borderBottom: `2px solid ${s.tabColor ?? spec.theme.primary}` } : undefined}>{s.name}</button>
        ))}
      </div>
    </div>
  );
}

function resolveList(ref: string, spec: SheetSpec, values: Record<string, CellValue[][]>): string[] {
  const [sheetPart, range] = ref.includes("!") ? ref.split("!") : [null, ref];
  const name = sheetPart?.replace(/^'|'$/g, "");
  const sheet = spec.sheets.find((s) => s.name === name) ?? spec.sheets[0];
  const { from, to } = parseRange(range);
  const out: string[] = [];
  for (let r = from.row; r <= to.row; r++) for (let c = from.col; c <= to.col; c++) {
    const v = values[sheet.name]?.[r]?.[c];
    if (v !== null && v !== undefined && v !== "") out.push(String(v));
  }
  return out;
}

/** Lightweight SVG preview of a chart from the live computed values. */
function MiniChart({ chart, values, palette }: { chart: Chart; values: CellValue[][]; palette: string[] }) {
  const pick = (ref: string) => {
    const { from, to } = parseRange(ref);
    const out: CellValue[] = [];
    for (let r = from.row; r <= to.row; r++) for (let c = from.col; c <= to.col; c++) out.push(values[r]?.[c] ?? null);
    return out;
  };
  const cats = pick(chart.categories).map((v) => String(v ?? ""));
  const series = chart.series.map((s) => ({ name: s.name, data: pick(s.ref).map((v) => (typeof v === "number" ? v : 0)) }));
  const W = 260, H = 150, pad = 18;
  const max = Math.max(1, ...series.flatMap((s) => s.data));
  let body: React.ReactNode;
  if (chart.type === "pie" || chart.type === "doughnut") {
    const data = series[0]?.data ?? [];
    const total = data.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    const cx = 75, cy = H / 2, R = 60;
    // Start angle of each slice = running sum of the previous slices.
    const starts = data.map((_, i) => -Math.PI / 2 + (data.slice(0, i).reduce((a, b) => a + Math.max(0, b), 0) / total) * Math.PI * 2);
    body = (<>
      {data.map((d, i) => {
        const a0 = starts[i];
        const a1 = a0 + (Math.max(0, d) / total) * Math.PI * 2;
        const large = a1 - a0 > Math.PI ? 1 : 0;
        // Rounded so server and client produce byte-identical paths (no hydration mismatch).
        const r2 = (n: number) => Math.round(n * 100) / 100;
        const p = `M${cx},${cy} L${r2(cx + R * Math.cos(a0))},${r2(cy + R * Math.sin(a0))} A${R},${R} 0 ${large} 1 ${r2(cx + R * Math.cos(a1))},${r2(cy + R * Math.sin(a1))} Z`;
        return <path key={i} d={p} fill={`#${palette[i % palette.length]}`} stroke="#fff" strokeWidth={1} />;
      })}
      {chart.type === "doughnut" && <circle cx={cx} cy={cy} r={R * 0.55} fill="#fff" />}
      {cats.slice(0, 8).map((c, i) => <g key={i}><rect x={150} y={12 + i * 16} width={8} height={8} fill={`#${palette[i % palette.length]}`} /><text x={162} y={20 + i * 16} fontSize={9} fill="#374151">{c.slice(0, 16)}</text></g>)}
    </>);
  } else if (chart.type === "line") {
    body = series.map((s, si) => <polyline key={si} fill="none" stroke={`#${palette[si]}`} strokeWidth={2} points={s.data.map((d, i) => `${Math.round(pad + (i * (W - 2 * pad)) / Math.max(1, s.data.length - 1))},${Math.round(H - pad - (d / max) * (H - 2 * pad))}`).join(" ")} />);
  } else {
    const n = cats.length || 1;
    const bw = (W - 2 * pad) / n;
    body = series.map((s, si) => s.data.map((d, i) => {
      const w = (bw * 0.75) / series.length;
      if (chart.type === "bar") {
        const h = (H - 2 * pad) / n;
        return <rect key={`${si}-${i}`} x={pad} y={pad + i * h + si * (h * 0.75 / series.length)} width={(d / max) * (W - 2 * pad)} height={(h * 0.75) / series.length} fill={`#${palette[si]}`} rx={1} />;
      }
      return <rect key={`${si}-${i}`} x={pad + i * bw + si * w + bw * 0.12} y={H - pad - (d / max) * (H - 2 * pad)} width={w} height={(d / max) * (H - 2 * pad)} fill={`#${palette[si]}`} rx={1} />;
    }));
  }
  return (
    <div className="mb-3 rounded-xl border border-line bg-white p-3">
      <p className="mb-1 text-xs font-semibold">{chart.title}</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">{body}</svg>
      {chart.series.length > 1 && <div className="mt-1 flex gap-3 text-[10px] text-muted">{chart.series.map((s, i) => <span key={s.name} className="flex items-center gap-1"><span className="size-2 rounded-sm" style={{ background: `#${palette[i]}` }} />{s.name}</span>)}</div>}
    </div>
  );
}
