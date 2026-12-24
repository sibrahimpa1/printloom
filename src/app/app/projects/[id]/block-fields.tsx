"use client";

import { useRef, useState } from "react";
import { type Block, type BlockType, BLOCK_LABELS } from "@/lib/doc/types";
import type { ImageSizes } from "@/lib/doc/preflight";
import { Choice, Field, Problem, Range, Text } from "./ui";

const splitLines = (s: string) => s.split("\n");
type OnImage = (id: string, size: NonNullable<ImageSizes[string]>) => void;

export function BlockFields({ block, update, onImage, variables }: { block: Block; update: (p: Partial<Block>) => void; onImage: OnImage; variables: string[] }) {
  const last = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const insert = (name: string) => {
    const el = last.current?.isConnected ? last.current : root.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>("textarea, input[type=text]");
    if (!el) return;
    const fresh = el !== last.current;
    const from = fresh ? el.value.length : el.selectionStart ?? el.value.length, to = fresh ? from : el.selectionEnd ?? from;
    el.focus();
    // Through the browser's own setter, so React sees a normal edit.
    const text = `{{${name}}}`, value = el.value.slice(0, from) + text + el.value.slice(to);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    requestAnimationFrame(() => el.setSelectionRange(from + text.length, from + text.length));
  };
  const hasText = !["image", "divider", "spacer", "calendar", "lines"].includes(block.type);
  return (
    <div ref={root} className="space-y-3" onFocus={(e) => { const t = e.target as HTMLElement; if (t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && t.type === "text")) last.current = t; }}>
      <Fields block={block} update={update} onImage={onImage} />
      {hasText && variables.length > 0 && (
        <div role="group" aria-label="Insert variable" className="flex flex-wrap gap-1.5">
          {variables.map((v) => <button key={v} type="button" className="tag !leading-6" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(v)}>{`{{${v}}}`}</button>)}
        </div>
      )}
    </div>
  );
}

function Fields({ block, update, onImage }: { block: Block; update: (p: Partial<Block>) => void; onImage: OnImage }) {
  switch (block.type) {
    case "heading":
      return (<>
        <Text label="Text" value={block.text} onText={(text) => update({ text })} />
        <Choice label="Size" value={String(block.level)} options={[["1", "Title"], ["2", "Section"], ["3", "Small"]]} onChoose={(v) => update({ level: Number(v) })} />
      </>);
    case "paragraph":
      return (<>
        <Text label="Text (**bold**, *italic*)" long={7} value={block.text} onText={(text) => update({ text })} />
        <Choice label="Alignment" value={block.align ?? "left"} options={[["left", "Left"], ["center", "Centre"], ["right", "Right"]]} onChoose={(align) => update({ align })} />
      </>);
    case "list": case "checklist":
      return (<>
        <Text label="One item per line" long={8} value={block.items.join("\n")} onText={(t) => update({ items: splitLines(t) })} />
        {block.type === "list" && <Check label="Numbered" checked={!!block.ordered} onCheck={(ordered) => update({ ordered })} />}
      </>);
    case "quote":
      return (<>
        <Text label="Quote" long={4} value={block.text} onText={(text) => update({ text })} />
        <Text label="Said by" value={block.attribution ?? ""} onText={(attribution) => update({ attribution })} />
      </>);
    case "callout":
      return (<>
        <Text label="Title" value={block.title ?? ""} onText={(title) => update({ title })} />
        <Text label="Text" long={4} value={block.text} onText={(text) => update({ text })} />
        <Choice label="Kind" value={block.tone} options={[["tip", "Tip"], ["info", "Info"], ["warning", "Warning"]]} onChoose={(tone) => update({ tone })} />
      </>);
    case "table": {
      const setCell = (r: number, c: number, v: string) => update({ rows: block.rows.map((row, ri) => (ri === r ? block.columns.map((_, ci) => (ci === c ? v : row[ci] ?? "")) : row)) });
      const cell = "w-24 px-1.5 py-1 text-[13px] focus-visible:-outline-offset-2";
      return (<>
        <div className="overflow-x-auto border border-line">
          <table>
            <thead><tr>{block.columns.map((c, i) => <th key={i} className="bg-brand-50 p-0"><input type="text" aria-label={`Heading ${i + 1}`} className={`${cell} font-semibold`} value={c} onChange={(e) => update({ columns: block.columns.map((x, j) => (j === i ? e.target.value : x)) })} /></th>)}</tr></thead>
            <tbody>{block.rows.map((r, ri) => <tr key={ri}>{block.columns.map((_, ci) => <td key={ci} className="border-t border-line p-0"><input type="text" aria-label={`Row ${ri + 1}, column ${ci + 1}`} className={cell} value={r[ci] ?? ""} onChange={(e) => setCell(ri, ci, e.target.value)} /></td>)}</tr>)}</tbody>
          </table>
        </div>
        <Stepper label="Rows" value={block.rows.length} min={1} max={200} onStep={(d) => update({ rows: d > 0 ? [...block.rows, block.columns.map(() => "")] : block.rows.slice(0, -1) })} />
        <Stepper label="Columns" value={block.columns.length} min={1} max={20} onStep={(d) => update(d > 0 ? { columns: [...block.columns, "Column"], rows: block.rows.map((r) => [...r, ""]) } : { columns: block.columns.slice(0, -1), rows: block.rows.map((r) => r.slice(0, block.columns.length - 1)) })} />
      </>);
    }
    case "lines":
      return (<>
        <Text label="Label" value={block.label ?? ""} onText={(label) => update({ label })} />
        <Range label="Lines" min={1} max={40} value={block.count} onValue={(count) => update({ count })} />
      </>);
    case "prompt":
      return (<>
        <Text label="Question" long={3} value={block.question} onText={(question) => update({ question })} />
        <Range label="Answer lines" min={1} max={20} value={block.lines} onValue={(lines) => update({ lines })} />
      </>);
    case "tracker":
      return (<>
        <Text label="Title" value={block.title ?? ""} onText={(title) => update({ title })} />
        <Text label="One row per line" long={6} value={block.rows.join("\n")} onText={(t) => update({ rows: splitLines(t) })} />
        <Text label="Columns, separated by commas" value={block.columns.join(", ")} onText={(t) => update({ columns: t.split(",").map((s) => s.trim()) })} />
      </>);
    case "calendar":
      return (<>
        <div className="grid grid-cols-2 gap-2">
          <Choice label="Month" value={String(block.month)} options={Array.from({ length: 12 }, (_, i) => [String(i + 1), new Date(2000, i, 1).toLocaleString("en-US", { month: "long" })])} onChoose={(v) => update({ month: Number(v) })} />
          <Choice label="Year" value={String(block.year)} options={Array.from({ length: 12 }, (_, i) => { const y = String(Math.min(block.year, new Date().getFullYear()) - 1 + i); return [y, y]; })} onChoose={(v) => update({ year: Number(v) })} />
        </div>
        <Choice label="Week starts on" value={block.weekStart ?? "mon"} options={[["mon", "Monday"], ["sun", "Sunday"]]} onChoose={(weekStart) => update({ weekStart })} />
        <Text label="Note" value={block.note ?? ""} onText={(note) => update({ note })} />
      </>);
    case "image":
      return (<>
        <Upload has={!!block.assetId} onDone={(id, size) => { onImage(id, size); update({ assetId: id }); }} />
        <Text label="Caption" value={block.caption ?? ""} onText={(caption) => update({ caption })} />
        <Range label="Height" unit=" px" min={40} max={900} value={block.height} onValue={(height) => update({ height })} />
        <Range label="Width" unit="%" min={20} max={100} value={block.widthPct ?? 100} onValue={(widthPct) => update({ widthPct })} />
      </>);
    case "spacer": return <Range label="Height" unit=" px" min={4} max={400} value={block.size} onValue={(size) => update({ size })} />;
    case "divider": return null;
  }
}

export function Check({ label, checked, onCheck, disabled }: { label: string; checked: boolean; onCheck: (v: boolean) => void; disabled?: boolean }) {
  return <label className={`flex min-h-6 items-center gap-2 ${disabled ? "text-muted" : ""}`}><input type="checkbox" className="size-4 accent-brand" checked={checked} disabled={disabled} onChange={(e) => onCheck(e.target.checked)} />{label}</label>;
}

function Stepper({ label, value, min, max, onStep }: { label: string; value: number; min: number; max: number; onStep: (d: 1 | -1) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex-1 text-[13px] font-semibold text-ink-2">{label}</span>
      <button type="button" className="btn btn-outline btn-icon" disabled={value <= min} onClick={() => onStep(-1)} aria-label={`Fewer ${label.toLowerCase()}`}>−</button>
      <span className="w-8 text-center tabular-nums">{value}</span>
      <button type="button" className="btn btn-outline btn-icon" disabled={value >= max} onClick={() => onStep(1)} aria-label={`More ${label.toLowerCase()}`}>+</button>
    </div>
  );
}

function Upload({ has, onDone }: { has: boolean; onDone: OnImage }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (<>
    <Field label={has ? "Replace image" : "Image, up to 5 MB"}>{(id) => (
      <input id={id} type="file" accept="image/*" disabled={busy} className="block w-full text-[13px] file:mr-3 file:rounded file:border-0 file:bg-brand file:px-3 file:py-1.5 file:font-semibold file:text-white" onChange={async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setBusy(true);
        setErr(null);
        const form = new FormData();
        form.append("file", file);
        try {
          const res = await fetch("/api/assets", { method: "POST", body: form });
          const j = await res.json();
          if (res.ok) onDone(j.id, { width: j.width, height: j.height });
          else setErr(j.error);
        } catch {
          setErr("The upload didn't go through. Try again.");
        }
        setBusy(false);
      }} />
    )}</Field>
    {busy && <p className="text-[13px] text-muted" role="status">Uploading</p>}
    {err && <Problem>{err}</Problem>}
  </>);
}

export function InsertMenu({ onAdd }: { onAdd: (t: BlockType) => void }) {
  return (
    <details onKeyDown={(e) => { if (e.key === "Escape") e.currentTarget.open = false; }}>
      <summary className="btn btn-outline w-full list-none">Add block</summary>
      <div className="mt-2 grid grid-cols-2 border border-line">
        {(Object.keys(BLOCK_LABELS) as BlockType[]).map((t) => (
          <button key={t} type="button" className="px-2 py-1.5 text-left text-[13px] hover:bg-brand-50 focus-visible:-outline-offset-2" onClick={(e) => { onAdd(t); e.currentTarget.closest("details")!.open = false; }}>{BLOCK_LABELS[t]}</button>
        ))}
      </div>
    </details>
  );
}
