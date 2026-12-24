"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Download, Loader2, Printer, Redo2, Undo2, X, type LucideIcon } from "lucide-react";
import type { DocSpec } from "@/lib/doc/types";
import type { Conflict, SaveStatus } from "./use-project-state";

export interface Capabilities {
  canExport: boolean; canGoogle: boolean; googleConfigured: boolean; googleConnected: boolean; demo: boolean; maxCopies: number;
  /** Without a server: PDFs come from the browser's own print dialog, and Google Sheets is out. */
  print?: (copies: DocSpec[]) => Promise<void>;
}
export interface Mode<M extends string> { id: M; label: string; icon: LucideIcon; count?: number }

const STATUS: Record<SaveStatus, string> = { saved: "Saved", unsaved: "Editing", saving: "Saving", error: "Offline, retrying", refused: "Not saved. Undo the last change.", conflict: "Changed in another tab" };
const FORMAT = { pdf: "PDF", docx: "Word", xlsx: "Excel" } as const;
type Format = keyof typeof FORMAT;

/** Header, mode palette, main area and side panel. Shared by the document and the spreadsheet editor. */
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
      a.download = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? `printloom.${format}`;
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

  return (
    <div className="flex h-dvh flex-col bg-white md:flex-row">
      <nav aria-label="Editor" className="on-ink order-last shrink-0 p-2 md:order-first md:p-3 md:pr-0">
        <div className="palette md:w-[84px] md:flex-col">
          <Link href="/app" className="flex-1 md:flex-none"><ArrowLeft size={18} aria-hidden />Products</Link>
          {modes.map((m) => (
            <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => onMode(m.id)} className="flex-1 md:flex-none">
              <m.icon size={18} aria-hidden />{m.label}
              {!!m.count && <span className="count" aria-label={`${m.count} to look at`}>{m.count}</span>}
            </button>
          ))}
        </div>
        {caps.demo && <a href="https://github.com/sibrahimpa1/printloom" className="tag mt-3 hidden w-[84px] text-center md:block">Demo data</a>}
      </nav>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
          <h1 className="sr-only">{title}</h1>
          <input value={title} onChange={(e) => onTitle(e.target.value)} aria-label="Product title" className="min-w-0 flex-1 basis-40 rounded-sm px-2 py-1 font-display text-xl hover:bg-brand-50" />
          <span className={`whitespace-nowrap text-[13px] ${["error", "refused", "conflict"].includes(status) ? "text-alert" : "text-muted"}`} data-testid="save-status" role="status">{STATUS[status]}</span>
          {caps.demo && <a href="https://github.com/sibrahimpa1/printloom" className="tag md:hidden">Demo data</a>}
          <span className="flex">
            <button type="button" className="btn btn-ghost btn-icon" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo"><Undo2 size={17} /></button>
            <button type="button" className="btn btn-ghost btn-icon" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo"><Redo2 size={17} /></button>
          </span>
          <span className="flex gap-2">
            {formats.map((f, i) => (
              <button key={f} type="button" className={`btn btn-sm ${i ? "btn-outline" : "btn-primary"}`} onClick={() => download(f)} disabled={!!busy} data-testid={`export-${f}`} aria-label={f === "pdf" && caps.print ? "Print or save as PDF" : `Download ${FORMAT[f]}`}>
                {busy === f ? <Loader2 size={15} className="animate-spin" aria-hidden /> : f === "pdf" && caps.print ? <Printer size={15} aria-hidden /> : <Download size={15} aria-hidden />}{FORMAT[f]}
              </button>
            ))}
            {formats.includes("xlsx") && !caps.print && <button type="button" className="btn btn-sm btn-outline" onClick={google} disabled={!!busy}>Google Sheets</button>}
          </span>
        </header>
        {msg && (
          <div role="status" className="note mx-3 mb-2 flex items-center gap-3">
            <span>{msg.text}</span>
            {msg.href && <a href={msg.href} target={msg.href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="link">{msg.label}</a>}
            <button type="button" className="ml-auto" onClick={() => setMsg(null)} aria-label="Dismiss"><X size={16} /></button>
          </div>
        )}
        {conflict && (
          <div role="alert" className="note note-alert mx-3 mb-2 flex flex-wrap items-center gap-3">
            <span>Both tabs changed: {conflict.labels.join(", ")}. Everything else was merged.</span>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => resolveConflict("mine")}>Keep this tab</button>
            <button type="button" className="btn btn-sm btn-outline" onClick={() => resolveConflict("theirs")}>Use the other tab</button>
          </div>
        )}
        {tools}
        <div className="flex min-h-0 flex-1 flex-col border-t-[1.5px] border-brand md:flex-row">
          <main className="min-h-0 min-w-0 flex-1">{children}</main>
          <aside aria-label={modes.find((m) => m.id === mode)?.label} className="h-[42%] shrink-0 overflow-y-auto border-t-[1.5px] border-brand p-4 md:h-auto md:w-[312px] md:border-l-[1.5px] md:border-t-0">{panel}</aside>
        </div>
      </div>
    </div>
  );
}
