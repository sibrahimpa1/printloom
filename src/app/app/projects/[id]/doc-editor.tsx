"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Copy, ImagePlus, Plus, Trash2, Type, LayoutPanelTop, Palette as PaletteIcon, Loader2 } from "lucide-react";
import { type Block, type BlockType, type DocSpec, type Page, BLOCK_LABELS, blankBlock, newId } from "@/lib/doc/types";
import { renderDocHtml, renderDocBody, docCss } from "@/lib/doc/render-html";
import { FONTS, STYLE_PRESETS } from "@/lib/doc/themes";
import { useProjectState } from "./use-project-state";
import { EditorToolbar, type Capabilities } from "./toolbar";

type Tab = "block" | "page" | "design";
interface EditorState { pageId?: string; blockId?: string | null; tab?: Tab }

const move = <T,>(arr: T[], from: number, to: number) => {
  if (to < 0 || to >= arr.length) return arr;
  const copy = arr.slice();
  const [x] = copy.splice(from, 1);
  copy.splice(to, 0, x);
  return copy;
};

const assetUrl = (b: Extract<Block, { type: "image" }>) => (b.assetId ? `/api/assets/${b.assetId}` : undefined);

/** Scale the pages down to the width of the frame. */
function fit(d: Document) {
  const page = d.querySelector<HTMLElement>(".page");
  const root = d.getElementById("pl-root");
  if (page && root) root.style.zoom = String(Math.min(1, ((d.defaultView?.innerWidth ?? 800) - 48) / page.offsetWidth));
}

const snippet = (b: Block): string => {
  switch (b.type) {
    case "heading": case "paragraph": case "quote": return b.text;
    case "callout": return b.title || b.text;
    case "list": case "checklist": return b.items.join(", ");
    case "table": return b.columns.join(" · ");
    case "prompt": return b.question;
    case "tracker": return b.title ?? b.rows.join(", ");
    case "calendar": return `${new Date(2000, b.month - 1, 1).toLocaleString("en-US", { month: "long" })} ${b.year}`;
    case "lines": return b.label || `${b.count} lines`;
    case "image": return b.caption || "Image";
    default: return "";
  }
};

export function DocEditor({ projectId, initial, version, editorState, caps }: { projectId: string; initial: DocSpec; version: number; editorState: EditorState | null; caps: Capabilities }) {
  const { spec, setSpec, status, undo, redo, canUndo, canRedo, save, saveEditorState } = useProjectState<DocSpec>(projectId, initial, version);
  const [pageId, setPageId] = useState(editorState?.pageId && initial.pages.some((p) => p.id === editorState.pageId) ? editorState.pageId : initial.pages[0]?.id);
  const [blockId, setBlockId] = useState<string | null>(editorState?.blockId ?? null);
  const [tab, setTab] = useState<Tab>(editorState?.tab ?? "block");
  const frame = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);

  const pageIndex = Math.max(0, spec.pages.findIndex((p) => p.id === pageId));
  const page = spec.pages[pageIndex];
  const block = page?.blocks.find((b) => b.id === blockId) ?? null;

  // Initial iframe document (never re-created, so scroll position survives edits).
  const initialHtml = useMemo(() => renderDocHtml(initial, { mode: "preview", resolveImage: assetUrl }), [initial]);

  const doc = () => (ready.current ? frame.current?.contentDocument ?? null : null);
  const scrollTo = useCallback((id: string, smooth = true) => {
    const el = doc()?.querySelector(`[data-block="${id}"], [data-page="${id}"]`);
    el?.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" });
  }, []);

  const pushPreview = useCallback(() => {
    const d = doc();
    if (!d) return;
    d.getElementById("pl-css")!.textContent = docCss(spec.theme, "preview");
    d.getElementById("pl-root")!.innerHTML = renderDocBody(spec, { mode: "preview", selectedBlockId: blockId, resolveImage: assetUrl });
    fit(d);
  }, [spec, blockId]);

  useEffect(() => {
    const t = setTimeout(pushPreview, 60);
    return () => clearTimeout(t);
  }, [pushPreview]);

  // The preview frame is sandboxed without scripts; the editor listens and draws from out here.
  const attach = useCallback(() => {
    const d = frame.current?.contentDocument;
    if (!d?.getElementById("pl-root") || d.readyState !== "complete" || ready.current) return;
    ready.current = true;
    d.addEventListener("click", (e) => {
      const at = (sel: string) => (e.target as Element).closest?.(sel);
      const b = at("[data-block]")?.getAttribute("data-block") ?? null;
      const p = at("[data-page]")?.getAttribute("data-page");
      if (p) setPageId(p);
      setBlockId(b);
      if (b) setTab("block");
    });
    d.defaultView?.addEventListener("resize", () => fit(d));
    fit(d);
    const target = editorState?.blockId ?? editorState?.pageId;
    if (target) scrollTo(target, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // With SSR the frame can finish loading before hydration attaches onLoad.
  useEffect(attach, [attach]);

  // Remember where the user is (continue where you left off).
  useEffect(() => {
    const t = setTimeout(() => saveEditorState({ pageId, blockId, tab }), 800);
    return () => clearTimeout(t);
  }, [pageId, blockId, tab, saveEditorState]);

  // ── mutations ──────────────────────────────────────────────────────
  const updatePage = (pid: string, fn: (p: Page) => Page) => setSpec((s) => ({ ...s, pages: s.pages.map((p) => (p.id === pid ? fn(p) : p)) }));
  const updateBlock = (patch: Partial<Block>) => {
    if (!page || !block) return;
    updatePage(page.id, (p) => ({ ...p, blocks: p.blocks.map((b) => (b.id === block.id ? ({ ...b, ...patch } as Block) : b)) }));
  };
  const addBlock = (type: BlockType) => {
    if (!page) return;
    const nb = blankBlock(type);
    const at = block ? page.blocks.findIndex((b) => b.id === block.id) + 1 : page.blocks.length;
    updatePage(page.id, (p) => ({ ...p, blocks: [...p.blocks.slice(0, at), nb, ...p.blocks.slice(at)] }));
    setBlockId(nb.id);
    setTab("block");
    setTimeout(() => scrollTo(nb.id), 150);
  };
  const blockAction = (action: "up" | "down" | "dup" | "del") => {
    if (!page || !block) return;
    const i = page.blocks.findIndex((b) => b.id === block.id);
    updatePage(page.id, (p) => {
      if (action === "up") return { ...p, blocks: move(p.blocks, i, i - 1) };
      if (action === "down") return { ...p, blocks: move(p.blocks, i, i + 1) };
      if (action === "dup") return { ...p, blocks: [...p.blocks.slice(0, i + 1), { ...structuredClone(block), id: newId() }, ...p.blocks.slice(i + 1)] };
      return { ...p, blocks: p.blocks.filter((b) => b.id !== block.id) };
    });
    if (action === "del") setBlockId(null);
  };
  const pageAction = (action: "add" | "dup" | "del" | "up" | "down") => {
    if (!page) return;
    setSpec((s) => {
      const pages = s.pages.slice();
      if (action === "add") {
        const np: Page = { id: newId("p"), layout: "standard", blocks: [blankBlock("heading"), blankBlock("paragraph")] };
        pages.splice(pageIndex + 1, 0, np);
        setPageId(np.id);
        setTimeout(() => scrollTo(np.id), 150);
      } else if (action === "dup") {
        const copy = structuredClone(page);
        const np = { ...copy, id: newId("p"), blocks: copy.blocks.map((b) => ({ ...b, id: newId() })) };
        pages.splice(pageIndex + 1, 0, np);
        setPageId(np.id);
      } else if (action === "del") {
        if (pages.length <= 1) return s;
        pages.splice(pageIndex, 1);
        setPageId(pages[Math.max(0, pageIndex - 1)].id);
      } else {
        return { ...s, pages: move(pages, pageIndex, pageIndex + (action === "up" ? -1 : 1)) };
      }
      return { ...s, pages };
    });
  };
  const setTheme = (patch: Partial<DocSpec["theme"]>) => setSpec((s) => ({ ...s, theme: { ...s.theme, ...patch } }));

  return (
    <div className="flex h-screen flex-col bg-[#f1eee8]">
      <EditorToolbar projectId={projectId} title={spec.title} onTitle={(t) => setSpec((s) => ({ ...s, title: t }))} status={status} undo={undo} redo={redo} canUndo={canUndo} canRedo={canRedo} kind="document" caps={caps} beforeExport={() => save()} />
      <div className="flex min-h-0 flex-1">
        {/* Pages & blocks */}
        <aside className="flex w-64 shrink-0 flex-col border-r border-line bg-white">
          <div className="flex items-center justify-between px-3 pb-2 pt-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">Pages ({spec.pages.length})</span>
            <button className="btn btn-ghost btn-sm" onClick={() => pageAction("add")} title="Add page"><Plus size={15} /></button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            {spec.pages.map((p, i) => {
              const title = p.blocks.find((b) => b.type === "heading") as Extract<Block, { type: "heading" }> | undefined;
              const active = p.id === page?.id;
              return (
                <div key={p.id} className={`mb-1 rounded-lg ${active ? "bg-brand-50" : ""}`}>
                  <button className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm" onClick={() => { setPageId(p.id); setBlockId(null); scrollTo(p.id); }}>
                    <span className="grid size-6 shrink-0 place-items-center rounded bg-white text-[11px] font-semibold text-muted ring-1 ring-line">{i + 1}</span>
                    <span className={`truncate ${active ? "font-semibold" : ""}`}>{title?.text || (p.blocks[0] ? snippet(p.blocks[0]) || BLOCK_LABELS[p.blocks[0].type] : "Blank page")}</span>
                  </button>
                  {active && (
                    <div className="pb-2 pl-3 pr-1">
                      {p.blocks.map((b) => (
                        <button key={b.id} onClick={() => { setBlockId(b.id); setTab("block"); scrollTo(b.id); }} className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs ${b.id === blockId ? "bg-white font-semibold shadow-sm ring-1 ring-brand/30" : "text-ink-2 hover:bg-white/70"}`}>
                          <span className="w-16 shrink-0 text-[10px] uppercase tracking-wide text-muted">{BLOCK_LABELS[b.type].split(" ")[0]}</span>
                          <span className="truncate">{snippet(b)}</span>
                        </button>
                      ))}
                      <AddBlockMenu onAdd={addBlock} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>

        {/* Live preview */}
        <main className="min-w-0 flex-1">
          <iframe
            ref={frame}
            title="Live preview"
            srcDoc={initialHtml}
            className="h-full w-full border-0"
            sandbox="allow-same-origin"
            onLoad={attach}
          />
        </main>

        {/* Inspector */}
        <aside className="flex w-80 shrink-0 flex-col border-l border-line bg-white">
          <div className="flex border-b border-line p-1.5">
            {([["block", "Content", Type], ["page", "Page", LayoutPanelTop], ["design", "Design", PaletteIcon]] as const).map(([id, label, Icon]) => (
              <button key={id} onClick={() => setTab(id)} className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold ${tab === id ? "bg-ink text-white" : "text-ink-2 hover:bg-black/5"}`}><Icon size={14} />{label}</button>
            ))}
          </div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            {tab === "block" && (block ? (
              <>
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">{BLOCK_LABELS[block.type]}</p>
                  <div className="flex">
                    <IconBtn title="Move up" onClick={() => blockAction("up")}><ChevronUp size={15} /></IconBtn>
                    <IconBtn title="Move down" onClick={() => blockAction("down")}><ChevronDown size={15} /></IconBtn>
                    <IconBtn title="Duplicate" onClick={() => blockAction("dup")}><Copy size={14} /></IconBtn>
                    <IconBtn title="Delete" onClick={() => blockAction("del")}><Trash2 size={14} className="text-[#b4462b]" /></IconBtn>
                  </div>
                </div>
                <BlockFields key={block.id} block={block} update={updateBlock} />
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-line p-5 text-center text-sm text-muted">
                Click any element in the preview, or pick one from the page list, to edit it.
                <div className="mt-3"><AddBlockMenu onAdd={addBlock} /></div>
              </div>
            ))}

            {tab === "page" && page && (
              <>
                <Field label={`Page ${pageIndex + 1} layout`}>
                  <select className="input" value={page.layout} onChange={(e) => updatePage(page.id, (p) => ({ ...p, layout: e.target.value as Page["layout"] }))}>
                    <option value="standard">Standard</option>
                    <option value="cover">Cover</option>
                    <option value="centered">Centered (prints, invitations)</option>
                    <option value="two-column">Two columns</option>
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <button className="btn btn-outline btn-sm" onClick={() => pageAction("up")}><ChevronUp size={14} /> Move up</button>
                  <button className="btn btn-outline btn-sm" onClick={() => pageAction("down")}><ChevronDown size={14} /> Move down</button>
                  <button className="btn btn-outline btn-sm" onClick={() => pageAction("dup")}><Copy size={14} /> Duplicate</button>
                  <button className="btn btn-outline btn-sm" onClick={() => pageAction("del")} disabled={spec.pages.length <= 1}><Trash2 size={14} /> Delete</button>
                </div>
                <button className="btn btn-dark btn-sm w-full" onClick={() => pageAction("add")}><Plus size={14} /> Add page after</button>
              </>
            )}

            {tab === "design" && (
              <>
                <Field label="Style preset">
                  <div className="grid grid-cols-2 gap-2">
                    {STYLE_PRESETS.map((s) => (
                      <button key={s.id} onClick={() => setTheme({ ...s.theme, pageSize: spec.theme.pageSize })} className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-[11px] font-semibold ${spec.theme.styleId === s.id ? "border-brand ring-2 ring-brand/20" : "border-line"}`}>
                        <span className="size-3 rounded-full" style={{ background: s.theme.palette.primary }} />
                        <span className="size-3 rounded-full" style={{ background: s.theme.palette.accent }} />
                        {s.name}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label="Colours">
                  <div className="grid grid-cols-2 gap-2">
                    {(Object.keys(spec.theme.palette) as (keyof DocSpec["theme"]["palette"])[]).map((k) => (
                      <label key={k} className="flex items-center gap-2 rounded-lg border border-line px-2 py-1 text-xs capitalize">
                        <input type="color" value={spec.theme.palette[k]} onChange={(e) => setTheme({ palette: { ...spec.theme.palette, [k]: e.target.value } })} className="size-6 cursor-pointer rounded border-0 bg-transparent p-0" />
                        {k}
                      </label>
                    ))}
                  </div>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Heading font"><select className="input" value={spec.theme.headingFont} onChange={(e) => setTheme({ headingFont: e.target.value })}>{FONTS.map((f) => <option key={f.name}>{f.name}</option>)}</select></Field>
                  <Field label="Body font"><select className="input" value={spec.theme.bodyFont} onChange={(e) => setTheme({ bodyFont: e.target.value })}>{FONTS.map((f) => <option key={f.name}>{f.name}</option>)}</select></Field>
                </div>
                <Field label={`Text size (${spec.theme.baseSize}pt)`}><input type="range" min={8} max={16} step={0.5} value={spec.theme.baseSize} onChange={(e) => setTheme({ baseSize: Number(e.target.value) })} className="w-full accent-[#5b4bdb]" /></Field>
                <Field label={`Corner radius (${spec.theme.radius}px)`}><input type="range" min={0} max={24} value={spec.theme.radius} onChange={(e) => setTheme({ radius: Number(e.target.value) })} className="w-full accent-[#5b4bdb]" /></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Paper"><select className="input" value={spec.theme.pageSize} onChange={(e) => setTheme({ pageSize: e.target.value as "letter" | "a4" })}><option value="letter">US Letter</option><option value="a4">A4</option></select></Field>
                  <Field label="Margins"><select className="input" value={spec.theme.margins} onChange={(e) => setTheme({ margins: e.target.value as DocSpec["theme"]["margins"] })}><option value="narrow">Narrow</option><option value="normal">Normal</option><option value="wide">Wide</option></select></Field>
                </div>
                <Field label="Decoration"><select className="input" value={spec.theme.ornament} onChange={(e) => setTheme({ ornament: e.target.value as DocSpec["theme"]["ornament"] })}>{["none", "band", "frame", "corner", "dots"].map((o) => <option key={o} value={o}>{o[0].toUpperCase() + o.slice(1)}</option>)}</select></Field>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function IconBtn({ children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className="rounded p-1.5 text-ink-2 hover:bg-black/5" {...p}>{children}</button>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><span className="label">{label}</span>{children}</div>;
}

function AddBlockMenu({ onAdd }: { onAdd: (t: BlockType) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative mt-1">
      <button className="flex w-full items-center justify-center gap-1 rounded border border-dashed border-line py-1 text-xs font-semibold text-brand hover:bg-brand-50" onClick={() => setOpen((o) => !o)}><Plus size={13} /> Add block</button>
      {open && (
        <div className="absolute left-0 right-0 z-20 mt-1 grid grid-cols-2 gap-1 rounded-lg border border-line bg-white p-1.5 shadow-xl">
          {(Object.keys(BLOCK_LABELS) as BlockType[]).map((t) => (
            <button key={t} className="rounded px-2 py-1 text-left text-xs hover:bg-brand-50" onClick={() => { onAdd(t); setOpen(false); }}>{BLOCK_LABELS[t]}</button>
          ))}
        </div>
      )}
    </div>
  );
}

const lines = (s: string) => s.split("\n");

function BlockFields({ block, update }: { block: Block; update: (p: Partial<Block>) => void }) {
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  switch (block.type) {
    case "heading":
      return (<>
        <Field label="Text"><input className="input" value={block.text} onChange={(e) => update({ text: e.target.value })} /></Field>
        <Field label="Level"><select className="input" value={block.level} onChange={(e) => update({ level: Number(e.target.value) })}><option value={1}>Title</option><option value={2}>Section</option><option value={3}>Small heading</option></select></Field>
      </>);
    case "paragraph":
      return (<>
        <Field label="Text"><textarea className="input min-h-40" value={block.text} onChange={(e) => update({ text: e.target.value })} /></Field>
        <p className="-mt-2 text-[11px] text-muted">Use **bold** and *italic*.</p>
        <Field label="Alignment"><select className="input" value={block.align ?? "left"} onChange={(e) => update({ align: e.target.value as "left" })}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></Field>
      </>);
    case "list":
    case "checklist":
      return (<>
        <Field label="Items (one per line)"><textarea className="input min-h-40" value={block.items.join("\n")} onChange={(e) => update({ items: lines(e.target.value) })} /></Field>
        {block.type === "list" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!block.ordered} onChange={(e) => update({ ordered: e.target.checked })} /> Numbered list</label>}
      </>);
    case "quote":
      return (<>
        <Field label="Quote"><textarea className="input min-h-28" value={block.text} onChange={(e) => update({ text: e.target.value })} /></Field>
        <Field label="Attribution"><input className="input" value={block.attribution ?? ""} onChange={(e) => update({ attribution: e.target.value })} /></Field>
      </>);
    case "callout":
      return (<>
        <Field label="Title"><input className="input" value={block.title ?? ""} onChange={(e) => update({ title: e.target.value })} /></Field>
        <Field label="Text"><textarea className="input min-h-28" value={block.text} onChange={(e) => update({ text: e.target.value })} /></Field>
        <Field label="Tone"><select className="input" value={block.tone} onChange={(e) => update({ tone: e.target.value as "tip" })}><option value="tip">Tip</option><option value="info">Info</option><option value="warning">Warning</option></select></Field>
      </>);
    case "table": {
      const setCell = (r: number, c: number, v: string) => update({ rows: block.rows.map((row, ri) => (ri === r ? block.columns.map((_, ci) => (ci === c ? v : row[ci] ?? "")) : row)) });
      return (<>
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="text-xs">
            <thead><tr>{block.columns.map((c, i) => <th key={i} className="bg-[#f6f3ee] p-0.5"><input className="w-24 rounded bg-transparent px-1 py-1 font-semibold outline-none focus:bg-white" value={c} onChange={(e) => update({ columns: block.columns.map((x, j) => (j === i ? e.target.value : x)) })} /></th>)}</tr></thead>
            <tbody>{block.rows.map((r, ri) => <tr key={ri}>{block.columns.map((_, ci) => <td key={ci} className="border-t border-line p-0.5"><input className="w-24 rounded px-1 py-1 outline-none focus:bg-brand-50" value={r[ci] ?? ""} onChange={(e) => setCell(ri, ci, e.target.value)} /></td>)}</tr>)}</tbody>
          </table>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn btn-outline btn-sm" onClick={() => update({ rows: [...block.rows, block.columns.map(() => "")] })}>+ Row</button>
          <button className="btn btn-outline btn-sm" onClick={() => update({ columns: [...block.columns, "Column"], rows: block.rows.map((r) => [...r, ""]) })}>+ Column</button>
          <button className="btn btn-outline btn-sm" disabled={block.rows.length <= 1} onClick={() => update({ rows: block.rows.slice(0, -1) })}>− Row</button>
          <button className="btn btn-outline btn-sm" disabled={block.columns.length <= 1} onClick={() => update({ columns: block.columns.slice(0, -1), rows: block.rows.map((r) => r.slice(0, block.columns.length - 1)) })}>− Column</button>
        </div>
      </>);
    }
    case "lines":
      return (<>
        <Field label="Label"><input className="input" value={block.label ?? ""} onChange={(e) => update({ label: e.target.value })} /></Field>
        <Field label={`Lines (${block.count})`}><input type="range" min={1} max={30} value={block.count} onChange={(e) => update({ count: Number(e.target.value) })} className="w-full accent-[#5b4bdb]" /></Field>
      </>);
    case "prompt":
      return (<>
        <Field label="Question"><textarea className="input min-h-20" value={block.question} onChange={(e) => update({ question: e.target.value })} /></Field>
        <Field label={`Answer lines (${block.lines})`}><input type="range" min={1} max={12} value={block.lines} onChange={(e) => update({ lines: Number(e.target.value) })} className="w-full accent-[#5b4bdb]" /></Field>
      </>);
    case "tracker":
      return (<>
        <Field label="Title"><input className="input" value={block.title ?? ""} onChange={(e) => update({ title: e.target.value })} /></Field>
        <Field label="Rows (one per line)"><textarea className="input min-h-28" value={block.rows.join("\n")} onChange={(e) => update({ rows: lines(e.target.value) })} /></Field>
        <Field label="Columns (comma separated)"><input className="input" value={block.columns.join(", ")} onChange={(e) => update({ columns: e.target.value.split(",").map((s) => s.trim()) })} /></Field>
      </>);
    case "calendar":
      return (<>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Month"><select className="input" value={block.month} onChange={(e) => update({ month: Number(e.target.value) })}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{new Date(2000, i, 1).toLocaleString("en-US", { month: "long" })}</option>)}</select></Field>
          <Field label="Year"><input className="input" type="number" min={2000} max={2100} value={block.year} onChange={(e) => update({ year: Number(e.target.value) })} /></Field>
        </div>
        <Field label="Week starts on"><select className="input" value={block.weekStart ?? "mon"} onChange={(e) => update({ weekStart: e.target.value as "mon" })}><option value="mon">Monday</option><option value="sun">Sunday</option></select></Field>
        <Field label="Note"><input className="input" value={block.note ?? ""} onChange={(e) => update({ note: e.target.value })} /></Field>
      </>);
    case "image":
      return (<>
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-line p-5 text-sm text-muted hover:bg-brand-50">
          {uploading ? <Loader2 className="animate-spin" /> : <ImagePlus />}
          {block.assetId ? "Replace image" : "Upload image (PNG, JPG, SVG · max 5 MB)"}
          <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setUploading(true);
            setErr(null);
            const fd = new FormData();
            fd.append("file", file);
            const res = await fetch("/api/assets", { method: "POST", body: fd });
            const j = await res.json();
            setUploading(false);
            if (res.ok) update({ assetId: j.id });
            else setErr(j.error);
          }} />
        </label>
        {err && <p className="text-xs text-[#b4462b]">{err}</p>}
        <Field label="Caption"><input className="input" value={block.caption ?? ""} onChange={(e) => update({ caption: e.target.value })} /></Field>
        <Field label={`Height (${block.height}px)`}><input type="range" min={60} max={800} value={block.height} onChange={(e) => update({ height: Number(e.target.value) })} className="w-full accent-[#5b4bdb]" /></Field>
      </>);
    case "spacer":
      return <Field label={`Space (${block.size}px)`}><input type="range" min={4} max={300} value={block.size} onChange={(e) => update({ size: Number(e.target.value) })} className="w-full accent-[#5b4bdb]" /></Field>;
    case "divider":
      return <p className="text-sm text-muted">A decorative divider in the accent colour.</p>;
  }
}
