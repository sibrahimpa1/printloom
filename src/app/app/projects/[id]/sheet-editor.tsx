"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { ChartColumn, History, ListChecks, Plus, Table2 } from "lucide-react";
import type { Cell, Sheet, SheetSpec } from "@/lib/sheet/types";
import { addr, colName, parseRange } from "@/lib/sheet/types";
import { evaluateSpec, isErrorValue, type CellValue } from "@/lib/sheet/evaluate";
import { applySheetFix, checkWorkbook, fixAllSheets, type SheetIssue } from "@/lib/sheet/check";
import { diffSheets, mergeSheets } from "@/lib/sheet/diff";
import { seriesPalette } from "@/lib/sheet/palette";
import { useProjectState } from "./use-project-state";
import { EditorFrame, type Capabilities, type Mode } from "./editor-frame";
import { IssueList } from "./issues";
import { MiniChart } from "./mini-chart";
import { useVersions, versionTitle, VersionsPanel } from "./versions";
import { Choice } from "./ui";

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

type ModeId = "edit" | "charts" | "check" | "versions";
const MODES: ModeId[] = ["edit", "charts", "check", "versions"];
interface EditorState { sheet?: number; cell?: string; mode?: string }
const FORMATS: [string, string][] = [["text", "Text"], ["number", "Number"], ["integer", "Whole number"], ["plain", "Plain number"], ["currency", "Currency"], ["percent", "Percent"], ["date", "Date"]];
const STYLES: [string, string][] = [["", "Plain"], ["input", "Input"], ["label", "Label"], ["header", "Heading"], ["calc", "Result"], ["total", "Total"], ["title", "Title"], ["subtitle", "Subtitle"], ["section", "Section"], ["note", "Note"], ["kpi", "Key figure"], ["kpiLabel", "Key figure label"]];

export function SheetEditor({ projectId, initial, version, editorState, caps }: { projectId: string; initial: SheetSpec; version: number; editorState: EditorState | null; caps: Capabilities }) {
  const { spec, setSpec, replace, save, saveEditorState, ...rest } = useProjectState<SheetSpec>(projectId, initial, version, mergeSheets);
  const [mode, setMode] = useState<ModeId>(MODES.find((m) => m !== "versions" && m === editorState?.mode) ?? "edit");
  const [si, setSi] = useState(Math.min(editorState?.sheet ?? 0, initial.sheets.length - 1));
  const [sel, setSel] = useState<{ col: number; row: number }>(() => {
    try { return editorState?.cell ? parseRange(editorState.cell).from : { col: 0, row: 0 }; } catch { return { col: 0, row: 0 }; }
  });
  const [draft, setDraft] = useState<string | null>(null);
  const versions = useVersions<SheetSpec>(projectId, mode === "versions", save);
  const gridRef = useRef<HTMLDivElement>(null);
  const deferred = useDeferredValue(spec);
  const evaluated = useMemo(() => evaluateSpec(deferred), [deferred]);
  const values = evaluated.values;
  const issues = useMemo(() => checkWorkbook(deferred, evaluated), [deferred, evaluated]);
  const sheet = spec.sheets[si] ?? spec.sheets[0];
  const cell = sheet.rows[sel.row]?.[sel.col] ?? null;

  useEffect(() => {
    const t = setTimeout(() => saveEditorState({ sheet: si, cell: addr(sel.col, sel.row), mode }), 800);
    return () => clearTimeout(t);
  }, [si, sel, mode, saveEditorState]);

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
    else if (e.key === "Backspace" || e.key === "Delete") { e.preventDefault(); writeCell(sel.col, sel.row, ""); }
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

  const flagged = new Set(mode === "check" ? issues.filter((i) => i.sheet === si).map((i) => `${i.col}:${i.row}`) : []);
  const patchCell = (patch: Partial<Cell>) => updateSheet((s) => ({ ...s, rows: s.rows.map((r, ri) => (ri !== sel.row ? r : r.map((c, ci) => (ci === sel.col ? { ...(c ?? {}), ...patch } : c)))) }));
  const goTo = (sheet: number, col: number, row: number) => {
    setSi(sheet);
    setSel({ col, row });
    setTimeout(() => document.getElementById(`cell-${row}-${col}`)?.scrollIntoView({ block: "center", inline: "center" }), 60);
  };
  const restore = async () => {
    const { picked } = versions;
    if (picked && (await versions.name(`Before restoring ${versionTitle(picked.version)}`.slice(0, 80)))) replace(picked.spec);
  };
  const diff = useMemo(() => (versions.picked ? diffSheets(versions.picked.spec, spec) : null), [versions.picked, spec]);
  const modes: Mode<ModeId>[] = [
    { id: "edit", label: "Edit", icon: Table2 },
    { id: "charts", label: "Charts", icon: ChartColumn },
    { id: "check", label: "Check", icon: ListChecks, count: issues.length },
    { id: "versions", label: "Versions", icon: History },
  ];

  const panel = mode === "edit" ? (
    <div className="space-y-4">
      <h2 className="subtitle" data-testid="cell-address">{addr(sel.col, sel.row)}</h2>
      <Choice label="Format" value={cell?.fmt ?? "text"} options={FORMATS} onChoose={(fmt) => patchCell({ fmt: fmt as Cell["fmt"] })} />
      <Choice label="Style" value={cell?.s ?? ""} options={STYLES} onChoose={(s) => patchCell({ s: (s || undefined) as Cell["s"] })} />
      <h2 className="subtitle border-t border-line pt-4">Workbook</h2>
      <Choice label="Currency" value={spec.currency} options={Object.keys(SYMBOL).map((c) => [c, c])} onChoose={(currency) => setSpec((s) => ({ ...s, currency }))} />
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {([["primary", "Headings"], ["accent", "Accent"], ["surface", "Tint"]] as const).map(([k, label]) => <label key={k} className="flex items-center gap-1.5 text-[13px]"><input type="color" value={spec.theme[k]} onChange={(e) => setSpec((s) => ({ ...s, theme: { ...s.theme, [k]: e.target.value } }))} className="swatch" />{label}</label>)}
      </div>
    </div>
  ) : mode === "charts" ? (
    sheet.charts.length ? <>{sheet.charts.map((ch, i) => <MiniChart key={i} chart={ch} values={vals} palette={seriesPalette(spec.theme)} />)}</> : <p className="text-muted">No charts on this sheet.</p>
  ) : mode === "check" ? (
    <IssueList<SheetIssue> issues={issues} onShow={(i) => goTo(i.sheet, i.col, i.row)} onFix={(i) => replace(applySheetFix(spec, i))} onFixAll={() => replace(fixAllSheets(spec).spec)} busy={false} clear="Formulas add up" />
  ) : (
    <VersionsPanel v={versions} onRestore={restore} />
  );

  const tools = (
    <div className="flex shrink-0 items-center gap-2 border-b border-line p-3">
      <span className="badge badge-brand min-w-12 justify-center tabular-nums" aria-hidden>{addr(sel.col, sel.row)}</span>
      <input
        id="pl-cell-input"
        aria-label={`Content of ${addr(sel.col, sel.row)}`}
        className="input flex-1"
        value={draft ?? raw}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") { commit(); setSel((s) => ({ ...s, row: Math.min(sheet.rows.length - 1, s.row + 1) })); gridRef.current?.focus(); }
          if (e.key === "Escape") { setDraft(null); gridRef.current?.focus(); }
        }}
        data-testid="formula-bar"
      />
      {listOptions.length > 0 && (
        <select className="input !w-40" aria-label="Pick from the list" value={typeof cellValue === "string" ? cellValue : ""} onChange={(e) => writeCell(sel.col, sel.row, e.target.value)}>
          <option value="">None</option>
          {listOptions.map((o) => <option key={o}>{o}</option>)}
        </select>
      )}
    </div>
  );

  return (
    <EditorFrame projectId={projectId} title={spec.title} onTitle={(title) => setSpec((s) => ({ ...s, title }))} {...rest} formats={["xlsx"]} caps={caps} beforeExport={() => save()} modes={modes} mode={mode} onMode={setMode} tools={tools} panel={panel}>
      {mode === "versions" && versions.picked && diff ? (
        <div className="stage h-full overflow-y-auto p-4 md:p-6" data-testid="compare">
          {diff.count ? (<>
            {diff.notes.length > 0 && <div className="card mb-4">{diff.notes.map((n) => <p key={n}>{n}</p>)}</div>}
            {diff.cells.length > 0 && (
              <div className="card overflow-x-auto !p-0"><table className="data">
                <thead><tr><th>Cell</th><th>{versionTitle(versions.picked.version)}</th><th>Now</th></tr></thead>
                <tbody>{diff.cells.slice(0, 200).map((c) => <tr key={c.sheet + c.address}><td className="whitespace-nowrap">{c.sheet} {c.address}</td><td className="break-all text-muted">{c.before}</td><td className="break-all">{c.after}</td></tr>)}</tbody>
              </table></div>
            )}
          </>) : <p className="card subtitle mx-auto max-w-sm text-center">Same as now</p>}
        </div>
      ) : (
      <div className="flex h-full flex-col">
        <div ref={gridRef} tabIndex={0} onKeyDown={onKey} aria-label={`${sheet.name}, ${addr(sel.col, sel.row)}`} role="group" className="min-h-0 flex-1 overflow-auto focus-visible:-outline-offset-2" data-testid="sheet-grid">
          <table className="border-separate border-spacing-0 text-[13px]">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="sticky left-0 z-20 w-10 border-b border-r border-line bg-well" />
                {sheet.colWidths.map((w, c) => <th key={c} className={`border-b border-r border-line bg-well px-1 py-1 text-xs font-medium ${c === sel.col ? "!bg-brand text-white" : "text-muted"}`} style={{ minWidth: Math.max(36, w * 7.2), maxWidth: Math.max(36, w * 7.2) }}>{colName(c)}</th>)}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map((r, ri) => (
                <tr key={ri}>
                  <td className={`sticky left-0 z-[5] border-b border-r border-line bg-well px-1 text-center text-xs font-medium ${ri === sel.row ? "!bg-brand text-white" : "text-muted"}`}>{ri + 1}</td>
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
                    if (s === "kpiLabel") Object.assign(style, { color: "#5d5670", fontSize: 12, fontWeight: 600, background: `${spec.theme.accent}22` });
                    if (s === "input") Object.assign(style, { color: "#1d4ed8", background: `${spec.theme.surface}88` });
                    if (s === "label") Object.assign(style, { fontWeight: 600 });
                    if (s === "note" || s === "subtitle") Object.assign(style, { color: "#5d5670", fontStyle: "italic" });
                    if (typeof v === "number" && v < 0) style.color = "#b3261e";
                    const isNum = typeof v === "number";
                    return (
                      <td
                        key={ci}
                        id={`cell-${ri}-${ci}`}
                        onClick={() => { commit(); setSel({ col: ci, row: ri }); }}
                        onDoubleClick={() => { setSel({ col: ci, row: ri }); setDraft(c?.f ? `=${c.f}` : c?.v == null ? "" : String(c.v)); setTimeout(() => document.getElementById("pl-cell-input")?.focus(), 0); }}
                        title={c?.f ? `=${c.f}` : undefined}
                        className={`h-7 ${typeof v === "string" && !r[ci + 1] ? "" : "truncate"} whitespace-nowrap border-b border-r border-line px-1.5 ${isNum ? "text-right tabular-nums" : ""} ${selected ? "outline outline-2 -outline-offset-2 outline-brand" : ""} ${err ? "text-alert" : ""} ${flagged.has(`${ci}:${ri}`) ? "flag" : ""}`}
                        style={style}
                      >
                        {display(v, c, spec.currency)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" className="btn btn-outline btn-sm m-2" onClick={() => updateSheet((s) => ({ ...s, rows: [...s.rows, Array(s.colWidths.length).fill(null)] }))}><Plus size={15} aria-hidden />Row</button>
        </div>

        <div className="flex shrink-0 gap-1.5 overflow-x-auto border-t border-line p-2.5" role="group" aria-label="Sheets">
          {spec.sheets.map((s, i) => <button key={s.name} type="button" aria-pressed={i === si} onClick={() => { commit(); setSi(i); setSel({ col: 0, row: 0 }); }} className="min-h-8 whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium text-ink-2 transition-colors hover:bg-brand-50 aria-pressed:bg-brand aria-pressed:text-white">{s.name}</button>)}
        </div>
      </div>
      )}
    </EditorFrame>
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
