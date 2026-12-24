"use client";

import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import type { DocSpec } from "@/lib/doc/types";
import { PAGE_SIZES, renderDocHtml } from "@/lib/doc/render-html";
import { paint } from "./layout-frame";

/** One page of a document, drawn small by the real renderer. Repaints in place, so it doesn't flicker while you type. */
export const PageThumb = memo(function PageThumb({ spec, page, width, highlight = "" }: { spec: DocSpec; page: number; width: number; highlight?: string }) {
  const size = PAGE_SIZES[spec.theme.pageSize];
  const w = size.w * 96, h = size.h * 96, scale = width / w;
  const frame = useRef<HTMLIFrameElement>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the first paint comes from srcDoc
  const html = useMemo(() => renderDocHtml(spec, { mode: "thumb", pages: [page] }), []);
  const draw = useCallback(() => {
    const d = frame.current?.contentDocument;
    if (d?.getElementById("pl-root")) paint(d, spec, { mode: "thumb", pages: [page] }, highlight);
  }, [spec, page, highlight]);
  useEffect(() => { const t = setTimeout(draw, 120); return () => clearTimeout(t); }, [draw]);
  return (
    <span className="sheet relative block overflow-hidden" style={{ width, height: h * scale }}>
      <iframe ref={frame} title={`Page ${page + 1}`} aria-hidden srcDoc={html} onLoad={draw} tabIndex={-1} sandbox="allow-same-origin" className="pointer-events-none absolute left-0 top-0 origin-top-left border-0" style={{ width: w, height: h, transform: `scale(${scale})` }} />
    </span>
  );
}, (a, b) => a.page === b.page && a.width === b.width && a.highlight === b.highlight && (a.spec === b.spec || (a.spec.theme === b.spec.theme && a.spec.print === b.spec.print && a.spec.title === b.spec.title && a.spec.pages[a.page] === b.spec.pages[b.page] && a.spec.pages.length === b.spec.pages.length)));
