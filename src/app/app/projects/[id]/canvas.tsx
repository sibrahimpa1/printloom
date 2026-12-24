"use client";

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Block, DocSpec } from "@/lib/doc/types";
import { BLEED_IN, MARGINS, PAGE_SIZES, renderDocHtml } from "@/lib/doc/render-html";
import { fontFaceCss } from "@/lib/doc/fonts";
import { measureDocument, type PageBox } from "@/lib/doc/measure";
import { assetUrl, fontUrl } from "@/lib/urls";
import { paint } from "./layout-frame";

const PX = 96;
const GAP = 28; // matches .doc in the renderer
const MARK = { error: "#be123c", warning: "#d97706" };

export interface CanvasHandle { reveal: (id: string, smooth?: boolean) => void }
interface Placed extends PageBox { x: number; y: number }
interface TextEdit { id: string; style: React.CSSProperties; multiline: boolean }

/**
 * The document, live. It is drawn in a frame without scripts; selection, guides,
 * problem marks and in-place typing are drawn over it from the outside.
 */
export function Canvas({ ref, spec, raw, zoom, selected, marks, guides, onPick, onText, onLayout }: {
  ref: React.Ref<CanvasHandle>;
  /** What is shown (variables filled with samples). */
  spec: DocSpec;
  /** What is edited (variables as {{codes}}). */
  raw: DocSpec;
  zoom: number | "fit";
  selected: string | null;
  /** Blocks and pages with a problem. */
  marks: Record<string, "error" | "warning">;
  guides: boolean;
  onPick: (pageId: string | null, blockId: string | null) => void;
  onText: (blockId: string, text: string) => void;
  onLayout: (layout: PageBox[], spec: DocSpec) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(1200);
  const [layout, setLayout] = useState<Placed[]>([]);
  const [hover, setHover] = useState<string | null>(null);
  const [edit, setEdit] = useState<TextEdit | null>(null);
  const pageW = PAGE_SIZES[spec.theme.pageSize].w * PX, pageH = PAGE_SIZES[spec.theme.pageSize].h * PX;
  const natural = pageW + GAP * 2;
  const scale = zoom === "fit" ? Math.min(1, Math.max(0.2, (width || natural) / natural)) : zoom;

  // eslint-disable-next-line react-hooks/exhaustive-deps -- the first paint; later ones redraw in place
  const html = useMemo(() => renderDocHtml(spec, { mode: "preview", resolveImage: assetUrl }), []);

  const draw = useCallback(() => {
    const d = frame.current?.contentDocument;
    if (!d?.getElementById("pl-root")) return;
    paint(d, spec, { mode: "preview" });
    const read = () => {
      const boxes = measureDocument(d);
      const places = [...d.querySelectorAll<HTMLElement>(".page")].map((p) => p.getBoundingClientRect());
      setLayout(boxes.map((b, i) => ({ ...b, x: places[i].left, y: places[i].top })));
      setHeight(d.getElementById("pl-root")!.offsetHeight);
      onLayout(boxes, spec);
    };
    read();
    // Text reflows once its font arrives.
    if (d.fonts.status !== "loaded") void d.fonts.ready.then(read);
  }, [spec, onLayout]);
  useEffect(() => { const t = setTimeout(draw, 50); return () => clearTimeout(t); }, [draw]);

  useLayoutEffect(() => {
    const el = scroller.current!;
    const o = new ResizeObserver(() => setWidth(el.clientWidth));
    o.observe(el);
    return () => o.disconnect();
  }, []);

  useImperativeHandle(ref, () => ({
    reveal(id, smooth = true) {
      const page = layout.find((p) => p.id === id) ?? layout.find((p) => p.blocks.some((b) => b.id === id));
      if (!page || !scroller.current) return;
      const b = page.blocks.find((x) => x.id === id);
      const top = (page.y + (b ? b.top * PX - 80 : -GAP / 2)) * scale;
      scroller.current.scrollTo({ top, behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" });
    },
  }), [layout, scale]);

  const at = (e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const el = frame.current?.contentDocument?.elementFromPoint((e.clientX - r.left) / scale, (e.clientY - r.top) / scale);
    return { page: el?.closest("[data-page]")?.getAttribute("data-page") ?? null, block: el?.closest("[data-block]")?.getAttribute("data-block") ?? null };
  };

  const blocks = useMemo(() => new Map(raw.pages.flatMap((p) => p.blocks).map((b) => [b.id, b])), [raw]);
  const startTyping = (id: string | null) => {
    const b = id ? blocks.get(id) : null;
    const d = frame.current?.contentDocument;
    if (!id || !b || !d || !("text" in b) || b.type === "callout") return;
    const outer = d.querySelector(`[data-block="${id}"]`);
    const el = b.type === "quote" ? outer?.querySelector("blockquote") : outer;
    if (!el) return;
    const cs = d.defaultView!.getComputedStyle(el), r = el.getBoundingClientRect();
    const fit = raw.pages.find((p) => p.blocks.includes(b))?.fit ?? 1;
    setEdit({
      id, multiline: b.type !== "heading",
      style: {
        left: r.left - 4, top: r.top - 2, width: Math.max(r.width + 8, 160), minHeight: r.height + 4,
        fontFamily: cs.fontFamily, fontSize: parseFloat(cs.fontSize) * fit, fontWeight: cs.fontWeight, fontStyle: cs.fontStyle, lineHeight: cs.lineHeight === "normal" ? undefined : `${parseFloat(cs.lineHeight) * fit}px`,
        color: cs.color, textAlign: cs.textAlign as "left", background: b.type === "quote" ? spec.theme.palette.surface : spec.theme.palette.background, padding: "2px 4px",
      },
    });
  };

  const box = (p: Placed, b: { left: number; top: number; right: number; bottom: number }, pad = 3) => ({ left: p.x + b.left * PX - pad, top: p.y + b.top * PX - pad, width: (b.right - b.left) * PX + pad * 2, height: (Math.min(b.bottom, pageH / PX) - b.top) * PX + pad * 2 }); // what runs off the page is not drawn
  const line = 1.5 / scale;
  const m = MARGINS[spec.theme.margins] * PX;
  const editing = edit ? blocks.get(edit.id) : null;

  return (
    <div ref={scroller} className="stage h-full overflow-auto" data-testid="canvas">
      <style>{fontFaceCss([spec.theme.headingFont, spec.theme.bodyFont], fontUrl)}</style>
      <div className="mx-auto" style={{ width: natural * scale, height: height * scale }}>
        <div className="relative origin-top-left" style={{ width: natural, height, transform: `scale(${scale})` }}>
          {layout.map((p) => <div key={p.id} className="absolute bg-white" style={{ left: p.x, top: p.y, width: pageW, height: pageH, borderRadius: 3, boxShadow: "0 0 0 1px rgb(60 25 110 / .08), 0 6px 14px rgb(60 25 110 / .08), 0 40px 60px -34px rgb(60 25 110 / .5)" }} />)}
          <iframe ref={frame} title="Preview" srcDoc={html} onLoad={draw} tabIndex={-1} scrolling="no" sandbox="allow-same-origin" className="absolute inset-0 h-full w-full border-0" />
          <div
            className="absolute inset-0"
            style={{ cursor: hover ? "pointer" : "default" }}
            onMouseMove={(e) => setHover(at(e).block)}
            onMouseLeave={() => setHover(null)}
            onClick={(e) => { const t = at(e); setEdit(null); if (t.page) onPick(t.page, t.block); }}
            onDoubleClick={(e) => startTyping(at(e).block)}
          />
          <div className="pointer-events-none absolute inset-0">
            {layout.map((p, i) => (
              <div key={p.id}>
                {guides && (<>
                  {spec.print?.bleed && <div className="absolute" style={{ left: p.x - BLEED_IN * PX, top: p.y - BLEED_IN * PX, width: pageW + 2 * BLEED_IN * PX, height: pageH + 2 * BLEED_IN * PX, outline: `${line}px dashed var(--color-pink)` }} />}
                  <div className="absolute" style={{ left: p.x + m, top: p.y + m, width: pageW - 2 * m, height: pageH - 2 * m - 0.35 * PX, outline: `${line}px dashed var(--color-brand)` }} />
                </>)}
                {marks[p.id] && <div className="absolute" style={{ left: p.x, top: p.y + pageH - 90, width: pageW, height: 90, borderBottom: `${4 / scale}px solid ${MARK[marks[p.id]]}`, background: `linear-gradient(to top, color-mix(in srgb, ${MARK[marks[p.id]]} 34%, transparent), transparent)` }} />}
                {p.blocks.map((b) => {
                  const mark = marks[b.id];
                  if ((b.id !== selected && b.id !== hover && !mark) || b.top * PX >= pageH) return null;
                  const color = mark ? MARK[mark] : "var(--color-brand)";
                  return <div key={b.id} className="absolute" data-mark={mark} style={{ ...box(p, b), borderRadius: 5 / scale, outline: `${(b.id === selected ? 2.5 : 1.5) / scale}px ${b.id === selected || mark ? "solid" : "dashed"} ${color}` }} />;
                })}
                <span className="sr-only">Page {i + 1}</span>
              </div>
            ))}
          </div>
          {edit && editing && "text" in editing && (
            <textarea
              autoFocus
              aria-label="Text"
              className="absolute resize-none overflow-hidden"
              style={{ ...edit.style, outline: `${2.5 / scale}px solid var(--color-brand)` }}
              value={editing.text}
              onFocus={(e) => { e.target.select(); e.target.style.height = `${e.target.scrollHeight}px`; }}
              onChange={(e) => { e.target.style.height = "0"; e.target.style.height = `${e.target.scrollHeight}px`; onText(edit.id, edit.multiline ? e.target.value : e.target.value.replace(/\n/g, " ")); }}
              onKeyDown={(e) => { if (e.key === "Escape" || (e.key === "Enter" && !edit.multiline)) { e.preventDefault(); setEdit(null); } }}
              onBlur={() => setEdit(null)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export type TextBlock = Extract<Block, { text: string }>;
