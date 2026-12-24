"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Copy, History, ListChecks, PenLine, Plus, Printer, Trash2, Users } from "lucide-react";
import { type Block, type BlockType, type DocSpec, type Page, type Theme, BLOCK_LABELS, blankBlock, newId } from "@/lib/doc/types";
import { FONTS, STYLE_PRESETS } from "@/lib/doc/themes";
import { mergeDocuments } from "@/lib/doc/diff";
import type { PageBox } from "@/lib/doc/measure";
import { applyFix, checkDocument, fixAll, printOf, type ImageSizes, type Issue } from "@/lib/doc/preflight";
import { textsOf, withSamples } from "@/lib/doc/text";
import { useProjectState } from "./use-project-state";
import { EditorFrame, type Capabilities, type Mode } from "./editor-frame";
import { Canvas, type CanvasHandle } from "./canvas";
import { useMeasure } from "./layout-frame";
import { PageThumb } from "./thumb";
import { BlockFields, Check, InsertMenu } from "./block-fields";
import { IssueList } from "./issues";
import { CopiesGrid, PersonalisePanel, useFits, type List } from "./personalise";
import { PrintPanel, SheetsGrid, useJob } from "./print-sheets";
import { useVersions, versionTitle, VersionsPanel } from "./versions";
import { Compare } from "./compare";
import { Choice, IconButton, Range } from "./ui";

type ModeId = "edit" | "check" | "personalise" | "print" | "versions";
type Tab = "block" | "page" | "design";
interface EditorState { pageId?: string; blockId?: string | null; tab?: string; mode?: string }
const MODES: ModeId[] = ["edit", "check", "personalise", "print", "versions"];
const TABS: [Tab, string][] = [["block", "Block"], ["page", "Page"], ["design", "Design"]];

const move = <T,>(list: T[], from: number, to: number): T[] => {
  if (to < 0 || to >= list.length) return list;
  const copy = list.slice();
  copy.splice(to, 0, ...copy.splice(from, 1));
  return copy;
};

export function DocEditor({ projectId, initial, version, editorState, caps, images: known }: { projectId: string; initial: DocSpec; version: number; editorState: EditorState | null; caps: Capabilities; images: ImageSizes }) {
  const { spec, setSpec, replace, save, saveEditorState, ...rest } = useProjectState<DocSpec>(projectId, initial, version, mergeDocuments);
  const [pageId, setPageId] = useState(editorState?.pageId ?? initial.pages[0].id);
  const [blockId, setBlockId] = useState<string | null>(editorState?.blockId ?? null);
  const [tab, setTab] = useState<Tab>(TABS.find(([t]) => t === editorState?.tab)?.[0] ?? "block");
  const [mode, setMode] = useState<ModeId>(MODES.find((m) => m !== "versions" && m === editorState?.mode) ?? "edit");
  const [images, setImages] = useState(known);
  const [layout, setLayout] = useState<PageBox[] | null>(null);
  const [zoom, setZoom] = useState<"fit" | number>("fit");
  const [fixing, setFixing] = useState(false);
  const [list, setList] = useState<List | null>(null);
  const [listed, setListed] = useState(true);
  const canvas = useRef<CanvasHandle>(null);
  const measure = useMeasure();
  const shown = useMemo(() => withSamples(spec), [spec]);
  const fits = useFits(spec, list, mode === "personalise" || (mode === "print" && listed), measure);
  const job = useJob(spec, shown, listed ? list : null, fits);
  const versions = useVersions<DocSpec>(projectId, mode === "versions", save);

  const pageIndex = Math.max(0, spec.pages.findIndex((p) => p.id === pageId));
  const page = spec.pages[pageIndex];
  const block = page.blocks.find((b) => b.id === blockId) ?? null;
  const print = printOf(spec);

  const onLayout = useCallback((boxes: PageBox[]) => setLayout(boxes), []);
  const issues = useMemo(() => (layout ? checkDocument({ spec, layout, images }) : []), [spec, layout, images]);
  const marks = useMemo(() => {
    const out: Record<string, "error" | "warning"> = {};
    if (mode === "check") for (const i of [...issues].reverse()) { if (i.blockId) out[i.blockId] = i.severity; if (i.rule === "overflow" && i.pageId) out[i.pageId] = i.severity; }
    return out;
  }, [issues, mode]);

  // Open where the customer left off.
  const revealed = useRef(false);
  useEffect(() => {
    if (!layout || revealed.current) return;
    revealed.current = true;
    if (editorState?.pageId) canvas.current?.reveal(editorState.blockId ?? editorState.pageId, false);
  }, [layout, editorState]);
  useEffect(() => {
    const t = setTimeout(() => saveEditorState({ pageId, blockId, tab, mode }), 800);
    return () => clearTimeout(t);
  }, [pageId, blockId, tab, mode, saveEditorState]);
  const revealSoon = (id: string) => setTimeout(() => canvas.current?.reveal(id), 160);

  // ── edits ──────────────────────────────────────────────────────────
  const updatePage = (id: string, fn: (p: Page) => Page) => setSpec((s) => ({ ...s, pages: s.pages.map((p) => (p.id === id ? fn(p) : p)) }));
  const updateBlock = (id: string, patch: Partial<Block>) => setSpec((s) => ({ ...s, pages: s.pages.map((p) => (p.blocks.some((b) => b.id === id) ? { ...p, blocks: p.blocks.map((b) => (b.id === id ? ({ ...b, ...patch } as Block) : b)) } : p)) }));
  const addBlock = (type: BlockType) => {
    const nb = blankBlock(type);
    const at = block ? page.blocks.indexOf(block) + 1 : page.blocks.length;
    updatePage(page.id, (p) => ({ ...p, blocks: [...p.blocks.slice(0, at), nb, ...p.blocks.slice(at)] }));
    setBlockId(nb.id);
    setTab("block");
    revealSoon(nb.id);
  };
  const blockAction = (action: "up" | "down" | "copy" | "delete") => {
    if (!block) return;
    const i = page.blocks.indexOf(block);
    updatePage(page.id, (p) => ({
      ...p,
      blocks: action === "up" ? move(p.blocks, i, i - 1) : action === "down" ? move(p.blocks, i, i + 1) : action === "copy" ? [...p.blocks.slice(0, i + 1), { ...structuredClone(block), id: newId() }, ...p.blocks.slice(i + 1)] : p.blocks.filter((b) => b.id !== block.id),
    }));
    if (action === "delete") setBlockId(null);
  };
  const pageAction = (action: "add" | "copy" | "delete" | "up" | "down") => {
    const at = pageIndex;
    if (action === "up" || action === "down") return setSpec((s) => ({ ...s, pages: move(s.pages, at, at + (action === "up" ? -1 : 1)) }));
    if (action === "delete") {
      if (spec.pages.length < 2) return;
      setPageId(spec.pages[at ? at - 1 : 1].id);
      setBlockId(null);
      return setSpec((s) => ({ ...s, pages: s.pages.filter((p) => p.id !== page.id) }));
    }
    const np: Page = action === "add" ? { id: newId("p"), layout: "standard", blocks: [] } : { ...structuredClone(page), id: newId("p"), blocks: page.blocks.map((b) => ({ ...structuredClone(b), id: newId() })) };
    setSpec((s) => ({ ...s, pages: [...s.pages.slice(0, at + 1), np, ...s.pages.slice(at + 1)] }));
    setPageId(np.id);
    setBlockId(null);
    revealSoon(np.id);
  };
  const setTheme = (patch: Partial<Theme>) => setSpec((s) => ({ ...s, theme: { ...s.theme, ...patch } }));
  const setPrint = (patch: Partial<typeof print>) => setSpec((s) => ({ ...s, print: { ...printOf(s), ...patch } }));

  // ── checks ─────────────────────────────────────────────────────────
  const fix = async (work: () => Promise<DocSpec>) => {
    setFixing(true);
    try {
      const next = await work();
      // Measuring takes a while on a long product; anything typed meanwhile stays.
      if (next !== spec) replace((now) => (now === spec ? next : mergeDocuments(spec, now, next).spec));
    } finally { setFixing(false); }
  };
  const fixOne = (i: Issue) => fix(async () => applyFix({ spec, layout: await measure(shown), images }, i));
  const fixEvery = () => fix(async () => (await fixAll(spec, measure, { images })).spec);
  const show = (i: Issue) => {
    if (i.pageId) setPageId(i.pageId);
    setBlockId(i.blockId ?? null);
    const target = i.blockId ?? i.pageId;
    if (target) canvas.current?.reveal(target);
    else if (i.rule === "contrast") { setMode("edit"); setTab("design"); }
  };
  const goTo = (i: number) => {
    const p = spec.pages[i];
    if (!p) return;
    setPageId(p.id);
    setBlockId(null);
    canvas.current?.reveal(p.id);
  };
  const restore = async () => {
    const { picked } = versions;
    if (picked && (await versions.name(`Before restoring ${versionTitle(picked.version)}`.slice(0, 80)))) replace(picked.spec);
  };

  const modes: Mode<ModeId>[] = [
    { id: "edit", label: "Edit", icon: PenLine },
    { id: "check", label: "Check", icon: ListChecks, count: issues.length },
    { id: "personalise", label: "Personalise", icon: Users },
    { id: "print", label: "Print", icon: Printer },
    { id: "versions", label: "Versions", icon: History },
  ];

  const panel = mode === "edit" ? (
    <div className="space-y-4">
      <div className="seg flex w-full" role="group" aria-label="What to edit">{TABS.map(([id, label]) => <button key={id} type="button" className="flex-1" aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}</div>
      {tab === "block" && (<>
        {block && (<>
          <div className="flex items-center justify-between gap-2">
            <h2 className="subtitle truncate">{BLOCK_LABELS[block.type]}</h2>
            <div className="-mr-2 flex">
              <IconButton label="Move up" onClick={() => blockAction("up")}><ChevronUp size={17} /></IconButton>
              <IconButton label="Move down" onClick={() => blockAction("down")}><ChevronDown size={17} /></IconButton>
              <IconButton label="Duplicate block" onClick={() => blockAction("copy")}><Copy size={16} /></IconButton>
              <IconButton label="Delete block" onClick={() => blockAction("delete")}><Trash2 size={16} /></IconButton>
            </div>
          </div>
          <BlockFields key={block.id} block={block} update={(p) => updateBlock(block.id, p)} onImage={(id, size) => setImages((m) => ({ ...m, [id]: size }))} variables={(spec.variables ?? []).map((v) => v.name)} />
        </>)}
        <InsertMenu onAdd={addBlock} />
        {!block && page.blocks.length > 0 && (
          <ul className="-mx-2.5" aria-label={`Blocks on page ${pageIndex + 1}`}>{page.blocks.map((b) => <li key={b.id}><button type="button" className="flex min-h-10 w-full items-center gap-2 rounded-xl px-2.5 text-left hover:bg-brand-50 hover:text-brand-600" onClick={() => { setBlockId(b.id); canvas.current?.reveal(b.id); }}><span className="shrink-0 font-medium">{BLOCK_LABELS[b.type]}</span> <span className="truncate text-[13px] text-muted">{textsOf(b).find((t) => t.trim())}</span></button></li>)}</ul>
        )}
      </>)}
      {tab === "page" && (<>
        <Choice label={`Layout of page ${pageIndex + 1}`} value={page.layout} options={[["standard", "Standard"], ["cover", "Cover"], ["centered", "Centred"], ["two-column", "Two columns"]]} onChoose={(l) => updatePage(page.id, (p) => ({ ...p, layout: l }))} />
        <Range label="Scale" unit="%" min={60} max={100} value={Math.round((page.fit ?? 1) * 100)} onValue={(n) => updatePage(page.id, (p) => ({ ...p, fit: n === 100 ? undefined : n / 100 }))} />
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => pageAction("up")} disabled={pageIndex === 0}>Move up</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => pageAction("down")} disabled={pageIndex === spec.pages.length - 1}>Move down</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => pageAction("copy")}>Duplicate</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => pageAction("delete")} disabled={spec.pages.length < 2}>Delete</button>
          <button type="button" className="btn btn-outline btn-sm col-span-2" onClick={() => pageAction("add")}>Add page after</button>
        </div>
      </>)}
      {tab === "design" && <Design theme={spec.theme} setTheme={setTheme} />}
    </div>
  ) : mode === "check" ? (
    <div className="space-y-5">
      <section className="space-y-3">
        <div className="seg flex w-full" role="group" aria-label="Print at">
          {([["home", "Home"], ["shop", "Print shop"], ["screen", "Screen"]] as const).map(([id, label]) => <button key={id} type="button" className="flex-1" aria-pressed={print.target === id} onClick={() => setPrint({ target: id, ...(id === "shop" ? {} : { bleed: false, marks: false }) })}>{label}</button>)}
        </div>
        {print.target === "shop" && <div className="flex gap-5"><Check label="Bleed" checked={print.bleed} onCheck={(bleed) => setPrint({ bleed, ...(bleed ? {} : { marks: false }) })} /><Check label="Crop marks" checked={print.marks} disabled={!print.bleed} onCheck={(m) => setPrint({ marks: m })} /></div>}
      </section>
      {layout && <IssueList issues={issues} onShow={show} onFix={fixOne} onFixAll={fixEvery} busy={fixing} clear="Ready to print" />}
    </div>
  ) : mode === "personalise" ? (
    <PersonalisePanel projectId={projectId} spec={spec} setVariables={(variables) => setSpec((s) => ({ ...s, variables }))} list={list} setList={setList} fits={fits} caps={caps} save={save} />
  ) : mode === "print" ? (
    <PrintPanel projectId={projectId} spec={spec} job={job} list={list} setLayout={(layout) => setPrint({ layout })} setListed={setListed} caps={caps} save={save} />
  ) : (
    <VersionsPanel v={versions} onRestore={restore} />
  );

  const covered = mode === "personalise" && list ? <CopiesGrid spec={spec} list={list} fits={fits} /> : mode === "print" ? <SheetsGrid job={job} /> : mode === "versions" && versions.picked ? <Compare then={versions.picked.spec} now={spec} title={versionTitle(versions.picked.version)} onChange={replace} /> : null;

  return (
    <EditorFrame projectId={projectId} title={spec.title} onTitle={(title) => setSpec((s) => ({ ...s, title }))} {...rest} formats={["pdf", "docx"]} caps={caps} printable={shown} beforeExport={() => save()} modes={modes} mode={mode} onMode={setMode} panel={panel}>
      {covered}
      <div className={covered ? "hidden" : "flex h-full"}>
        <ol aria-label="Pages" className="hidden w-[124px] shrink-0 space-y-3 overflow-y-auto border-r border-line p-4 lg:block">
          {spec.pages.map((p, i) => (
            <li key={p.id}>
              <button type="button" aria-current={p.id === page.id ? "page" : undefined} onClick={() => goTo(i)} className="group block rounded-md">
                <PageThumb spec={shown} page={i} width={92} />
                <span className="mx-auto mt-2 block w-fit min-w-6 rounded-full px-2 text-center text-[12px] leading-5 tabular-nums text-muted group-aria-[current]:bg-brand group-aria-[current]:text-white">{i + 1}</span>
              </button>
            </li>
          ))}
          <li><button type="button" className="btn btn-outline btn-sm w-[92px]" onClick={() => pageAction("add")}><Plus size={15} aria-hidden />Page</button></li>
        </ol>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <Canvas ref={canvas} spec={shown} raw={spec} zoom={zoom} selected={blockId} marks={marks} guides={mode === "check" && print.target !== "screen"} onLayout={onLayout}
              onPick={(p, b) => { if (p) setPageId(p); setBlockId(b); if (b && mode === "edit") setTab("block"); }}
              onText={(id, text) => updateBlock(id, { text })} />
          </div>
          <div className="flex shrink-0 items-center gap-1 border-t border-line px-3 py-1.5">
            <IconButton label="Previous page" disabled={pageIndex === 0} onClick={() => goTo(pageIndex - 1)}><ChevronLeft size={17} /></IconButton>
            <span className="text-[13px] tabular-nums">Page {pageIndex + 1} of {spec.pages.length}</span>
            <IconButton label="Next page" disabled={pageIndex === spec.pages.length - 1} onClick={() => goTo(pageIndex + 1)}><ChevronRight size={17} /></IconButton>
            <label className="ml-auto flex items-center gap-2 text-[13px]">Zoom
              <select className="input !h-9 !min-h-0 !w-auto !py-0" value={zoom} onChange={(e) => setZoom(e.target.value === "fit" ? "fit" : Number(e.target.value))}><option value="fit">Fit</option>{[0.5, 0.75, 1, 1.5, 2].map((z) => <option key={z} value={z}>{z * 100}%</option>)}</select>
            </label>
          </div>
        </div>
      </div>
    </EditorFrame>
  );
}

const INKS = { primary: "Headings", secondary: "Subheads", accent: "Accent", background: "Paper", surface: "Tint", text: "Text", muted: "Quiet" } as const;

function Design({ theme, setTheme }: { theme: Theme; setTheme: (p: Partial<Theme>) => void }) {
  const fonts = FONTS.map((f) => [f.name, f.name] as [string, string]);
  return (<>
    <div className="grid grid-cols-2 gap-2" role="group" aria-label="Style">
      {STYLE_PRESETS.map((s) => (
        <button key={s.id} type="button" aria-pressed={theme.styleId === s.id} onClick={() => setTheme({ ...s.theme, pageSize: theme.pageSize })} className="flex min-h-10 items-center gap-2 rounded-xl border border-line-2 p-1.5 text-left text-[13px] leading-4 transition-colors hover:border-[#bda9e6] aria-pressed:border-brand aria-pressed:bg-brand-50 aria-pressed:font-medium">
          <span aria-hidden className="flex shrink-0 overflow-hidden rounded-lg"><i className="h-7 w-3" style={{ background: s.theme.palette.primary }} /><i className="h-7 w-3" style={{ background: s.theme.palette.accent }} /></span>{s.name}
        </button>
      ))}
    </div>
    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
      {(Object.keys(INKS) as (keyof typeof INKS)[]).map((k) => <label key={k} className="flex items-center gap-2 text-[13px]"><input type="color" value={theme.palette[k]} onChange={(e) => setTheme({ palette: { ...theme.palette, [k]: e.target.value } })} className="swatch" />{INKS[k]}</label>)}
    </div>
    <div className="grid grid-cols-2 gap-3">
      <Choice label="Heading font" value={theme.headingFont} options={fonts} onChoose={(headingFont) => setTheme({ headingFont })} />
      <Choice label="Body font" value={theme.bodyFont} options={fonts} onChoose={(bodyFont) => setTheme({ bodyFont })} />
      <Choice label="Paper" value={theme.pageSize} options={[["letter", "US Letter"], ["a4", "A4"]]} onChoose={(pageSize) => setTheme({ pageSize })} />
      <Choice label="Margins" value={theme.margins} options={[["narrow", "Narrow"], ["normal", "Normal"], ["wide", "Wide"]]} onChoose={(margins) => setTheme({ margins })} />
    </div>
    <Choice label="Decoration" value={theme.ornament} options={[["none", "None"], ["band", "Band"], ["frame", "Frame"], ["corner", "Corners"], ["dots", "Dots"]]} onChoose={(ornament) => setTheme({ ornament })} />
    <Range label="Text size" unit=" pt" min={8} max={16} step={0.5} value={theme.baseSize} onValue={(baseSize) => setTheme({ baseSize })} />
    <Range label="Corners" unit=" px" min={0} max={24} value={theme.radius} onValue={(radius) => setTheme({ radius })} />
  </>);
}
