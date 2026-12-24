"use client";

import { useEffect, useRef } from "react";
import type { Block, DocSpec } from "@/lib/doc/types";
import { docCss, renderDocBody, renderDocHtml, type RenderOptions } from "@/lib/doc/render-html";
import { measureDocument, type PageBox } from "@/lib/doc/measure";

export const assetUrl = (b: Extract<Block, { type: "image" }>) => (b.assetId ? `/api/assets/${b.assetId}` : undefined);

/** Redraw a sandboxed preview from outside. The frame itself can't run scripts. */
export function paint(d: Document, spec: DocSpec, opts: RenderOptions, extraCss = "") {
  const css = docCss(spec.theme, opts.mode, undefined, spec.print) + extraCss;
  const style = d.getElementById("pl-css")!;
  if (style.textContent !== css) style.textContent = css;
  d.getElementById("pl-root")!.innerHTML = renderDocBody(spec, { ...opts, resolveImage: assetUrl });
}

export type Measure = (spec: DocSpec) => Promise<PageBox[]>;

/** A hidden frame that lays out any version of the document and reports where everything landed. */
export function useMeasure(): Measure {
  const frame = useRef<Promise<Document> | null>(null);
  const el = useRef<HTMLIFrameElement | null>(null);
  useEffect(() => () => { el.current?.remove(); el.current = null; frame.current = null; }, []);
  const measure = useRef<Measure>(async (spec) => {
    frame.current ??= new Promise((resolve) => {
      const f = document.createElement("iframe");
      f.sandbox.add("allow-same-origin");
      f.setAttribute("aria-hidden", "true");
      f.tabIndex = -1;
      f.style.cssText = "position:fixed;left:-3000px;top:0;width:900px;height:1200px;border:0;visibility:hidden";
      f.srcdoc = renderDocHtml(spec, { mode: "preview" });
      f.onload = () => resolve(f.contentDocument!);
      document.body.append(f);
      el.current = f;
    });
    const d = await frame.current;
    paint(d, spec, { mode: "preview" });
    void d.body.offsetHeight; // lay out, so the fonts it needs start loading
    await d.fonts.ready;
    return measureDocument(d);
  });
  // eslint-disable-next-line react-hooks/refs -- a stable function, created once
  return measure.current;
}
