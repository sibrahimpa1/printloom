import { lazy, useEffect, useState } from "react";
import type { Capabilities } from "../../src/app/app/projects/[id]/editor-frame";
import { MAX_ROWS } from "../../src/lib/doc/personalise";
import type { DocSpec } from "../../src/lib/doc/types";
import type { SheetSpec } from "../../src/lib/sheet/types";
import { api, store } from "../backend";
import { print } from "../print";
import type { Asset, Project } from "../store";
import { showImage } from "../urls";

const DocEditor = lazy(() => import("../../src/app/app/projects/[id]/doc-editor").then((m) => ({ default: m.DocEditor })));
const SheetEditor = lazy(() => import("../../src/app/app/projects/[id]/sheet-editor").then((m) => ({ default: m.SheetEditor })));

const CAPS: Capabilities = { demo: true, canExport: true, maxCopies: MAX_ROWS, canGoogle: false, googleConfigured: false, googleConnected: false, print };

export default function Editor({ id, mode }: { id: string; mode?: string }) {
  const [open, setOpen] = useState<{ project: Project | null; images: Asset[] } | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([api.project(id), store.all("assets")]).then(([project, images]) => {
      images.forEach(showImage);
      if (live) setOpen({ project, images });
    });
    return () => { live = false; };
  }, [id]);
  const title = open?.project?.title;
  useEffect(() => { document.title = title ?? "Printloom"; }, [title]);
  if (!open) return null;
  const { project: p, images } = open;
  if (!p) return <div className="card mx-auto mt-16 grid max-w-md justify-items-center gap-5 !py-14 text-center"><h1 className="title">This product isn&apos;t in this browser</h1><a className="btn btn-primary" href="#/app">Products</a></div>;
  const shared = { projectId: p.id, version: p.version, editorState: { ...p.editorState, ...(mode && { mode }) } as never, caps: CAPS };
  return (
    <div className="fixed inset-0 z-40 bg-canvas">
      {p.kind === "document"
        ? <DocEditor {...shared} initial={p.spec as DocSpec} images={Object.fromEntries(images.map((a) => [a.id, a]))} />
        : <SheetEditor {...shared} initial={p.spec as SheetSpec} />}
    </div>
  );
}
