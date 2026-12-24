"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Download, Loader2, Printer, Redo2, Undo2, X, type LucideIcon } from "lucide-react";
import type { DocSpec } from "@/lib/doc/types";
import { attachmentName } from "@/lib/names";
import type { Conflict, SaveStatus } from "./use-project-state";

export interface Capabilities {
  canExport: boolean; canGoogle: boolean; googleConfigured: boolean; googleConnected: boolean; demo: boolean; maxCopies: number;
  /** Without a server: PDFs come from the browser's own print dialog, and Google Sheets is out. */
  print?: (copies: DocSpec[]) => Promise<void>;
}
export interface Mode<M extends string> { id: M; label: string; icon: LucideIcon; count?: number }

const STATUS: Record<SaveStatus, string> = { saved: "Saved", unsaved: "Editing", saving: "Saving", error: "Offline, retrying", refused: "Not saved. Undo the last change.", "signed-out": "Not saved. Log in again in another tab.", gone: "Not saved. This product was deleted.", conflict: "Changed in another tab" };
const FORMAT = { pdf: "PDF", docx: "Word", xlsx: "Excel" } as const;
type Format = keyof typeof FORMAT;

/** Bar with the modes, main area and side panel. Shared by the document and the spreadsheet editor. */
export function EditorFrame<M extends string, S>({ projectId, title, onTitle, status, undo, redo, canUndo, canRedo, formats, caps, printable, beforeExport, modes, mode, onMode, conflict, resolveConflict, tools, panel, children }: {
  projectId: string; title: string; onTitle: (t: string) => void; status: SaveStatus; undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean;
  formats: Format[]; caps: Capabilities; printable?: DocSpec; beforeExport: () => Promise<void>;
  modes: Mode<M>[]; mode: M; onMode: (m: M) => void;
  conflict: Conflict<S> | null; resolveConflict: (keep: "mine" | "theirs") => void;
  tools?: React.ReactNode; panel: React.ReactNode; children: React.ReactNode;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; href?: string; label?: string } | null>(null);
  const plans = (text: string) => setMsg({ text, href: "/pricing", label: "See plans" });

  async function run(name: string, work: () => Promise<void>) {
    setBusy(name);
    setMsg(null);
    try {
      await beforeExport();
      await work();
    } catch {
      setMsg({ text: "Couldn't reach the server. Try again." });
    } finally {
      setBusy(null);
    }
  }
  const download = (format: Format) => {
    if (!caps.canExport) return plans("Downloads are part of the Creator and Pro plans.");
    const { print } = caps;
    if (format === "pdf" && print && printable) return void run(format, () => print([printable]));
    void run(format, async () => {
      const res = await fetch(`/api/projects/${projectId}/export?format=${format}`);
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        return setMsg({ text: j.error ?? "The file couldn't be made. Try again.", href: j.upgrade, label: "See plans" });
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await res.blob());
      a.download = attachmentName(res.headers.get("content-disposition")) ?? `printloom.${format}`;
      a.click();
      URL.revokeObjectURL(a.href);
    });
  };
  const google = () => {
    if (!caps.googleConfigured) return setMsg({ text: "Google isn't connected to this server." });
    if (!caps.canGoogle) return plans("Google Sheets is part of the Creator and Pro plans.");
    if (!caps.googleConnected) return void window.open(`/api/google/connect?return=/app/projects/${projectId}`, "_self");
    void run("google", async () => {
      const res = await fetch(`/api/projects/${projectId}/google-sheets`, { method: "POST" });
      const j = await res.json();
      if (res.ok) setMsg({ text: "Saved to your Google Drive.", href: j.url, label: "Open" });
      else if (j.connect) window.open(j.connect, "_self");
      else setMsg({ text: j.error ?? "Google Sheets didn't accept the file.", href: j.upgrade, label: "See plans" });
    });
  };

  // A link can ask for a mode once; after that the editor remembers its own.
  useEffect(() => { if (/\?mode=\w+$/.test(location.href)) history.replaceState(history.state, "", location.href.replace(/\?mode=\w+$/, "")); }, []);

  return (
    <div className="flex h-dvh flex-col gap-2 p-2 pb-[88px] md:gap-3 md:p-3">
      <header className="bar !static shrink-0 flex-wrap !gap-x-2 gap-y-1 !py-1.5 md:!min-h-[58px]">
        <h1 className="sr-only">{title}</h1>
        <nav aria-label="Editor" className="nav md:contents">
          <Link href="/app" className="md:!w-10 md:shrink-0 md:!bg-brand-50 md:!px-0 md:!text-brand-600 md:hover:!bg-brand-100"><ArrowLeft size={18} aria-hidden /><span className="md:sr-only">Products</span></Link>
          {modes.map((m, i) => (
            <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => onMode(m.id)} className={`md:order-2 lg:!px-4 ${i ? "" : "md:ml-auto"} ${i === modes.length - 1 ? "md:mr-auto" : ""} md:!px-3`}>
              <m.icon size={18} aria-hidden />{m.label}
              {!!m.count && <span className="count" aria-label={`${m.count} to look at`}>{m.count}</span>}
            </button>
          ))}
        </nav>
        <div className="min-w-0 flex-1 basis-40 md:order-1 md:max-w-[300px]">
          <input value={title} onChange={(e) => onTitle(e.target.value)} aria-label="Product title" className="block w-full truncate rounded-lg px-2 text-[16px] max-md:-ml-1 max-md:px-1 font-semibold tracking-tight hover:bg-brand-50" />
          <span className={`block truncate px-2 text-[12px] leading-4 max-md:px-0 ${["error", "refused", "signed-out", "gone", "conflict"].includes(status) ? "text-alert" : "text-muted"}`} data-testid="save-status" role="status">{STATUS[status]}</span>
        </div>
        <span className="flex md:order-3">
          <button type="button" className="btn btn-ghost btn-icon" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo"><Undo2 size={17} /></button>
          <button type="button" className="btn btn-ghost btn-icon" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo"><Redo2 size={17} /></button>
        </span>
        <span className="flex gap-2 md:order-4">
          {formats.map((f, i) => (
            <button key={f} type="button" className={`btn !px-3 max-md:!min-h-[34px] ${i ? "btn-outline" : "btn-primary"}`} onClick={() => download(f)} disabled={!!busy} data-testid={`export-${f}`} aria-label={f === "pdf" && caps.print ? "Print or save as PDF" : `Download ${FORMAT[f]}`}>
              {busy === f ? <Loader2 size={16} className="animate-spin" aria-hidden /> : f === "pdf" && caps.print ? <Printer size={16} aria-hidden /> : <Download size={16} aria-hidden />}{FORMAT[f]}
            </button>
          ))}
          {formats.includes("xlsx") && !caps.print && <button type="button" className="btn btn-outline !px-3" onClick={google} disabled={!!busy}>Google Sheets</button>}
        </span>
      </header>
      {msg && (
        <div role="status" className="note flex items-center gap-3">
          <span>{msg.text}</span>
          {msg.href && <a href={msg.href} target={msg.href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="link">{msg.label}</a>}
          <button type="button" className="btn btn-ghost btn-icon -my-2 ml-auto" onClick={() => setMsg(null)} aria-label="Dismiss"><X size={16} /></button>
        </div>
      )}
      {conflict && (
        <div role="alert" className="note note-alert flex flex-wrap items-center gap-3">
          <span>Both tabs changed: {conflict.labels.join(", ")}. Everything else was merged.</span>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => resolveConflict("mine")}>Keep this tab</button>
          <button type="button" className="btn btn-sm btn-outline" onClick={() => resolveConflict("theirs")}>Use the other tab</button>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-2 md:flex-row md:gap-3">
        <main className="card flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden !p-0">{tools}<div className="min-h-0 flex-1">{children}</div></main>
        <aside aria-label={modes.find((m) => m.id === mode)?.label} className="card h-[42%] shrink-0 overflow-y-auto !p-4 md:h-auto md:w-[324px] md:!p-5">
          {panel}
          {caps.demo && <p className="mt-6"><a href="https://github.com/sibrahimpa1/printloom" className="badge badge-brand hover:underline">Demo data</a></p>}
        </aside>
      </div>
    </div>
  );
}
