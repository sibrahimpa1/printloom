"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Check, CloudOff, Download, Loader2, Lock, Redo2, Undo2, AlertTriangle, Sheet as SheetIcon } from "lucide-react";
import type { SaveStatus } from "./use-project-state";

export interface Capabilities {
  canExport: boolean;
  canGoogle: boolean;
  googleConfigured: boolean;
  googleConnected: boolean;
}

export function SaveBadge({ status }: { status: SaveStatus }) {
  const map = {
    saved: { icon: <Check size={14} />, text: "All changes saved", cls: "text-mint" },
    unsaved: { icon: <span className="size-2 rounded-full bg-amber" />, text: "Unsaved changes", cls: "text-muted" },
    saving: { icon: <Loader2 size={14} className="animate-spin" />, text: "Saving…", cls: "text-muted" },
    error: { icon: <CloudOff size={14} />, text: "Offline — will retry", cls: "text-[#b4462b]" },
    conflict: { icon: <AlertTriangle size={14} />, text: "Edited in another tab — reload", cls: "text-[#b4462b]" },
  }[status];
  return <span className={`flex items-center gap-1.5 text-xs font-medium ${map.cls}`} data-testid="save-status">{map.icon}{map.text}</span>;
}

export function EditorToolbar(props: {
  projectId: string;
  title: string;
  onTitle: (t: string) => void;
  status: SaveStatus;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  kind: "document" | "spreadsheet";
  caps: Capabilities;
  beforeExport: () => Promise<void>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; href?: string; label?: string } | null>(null);
  const formats = props.kind === "document" ? (["pdf", "docx"] as const) : (["xlsx"] as const);

  async function download(format: string) {
    if (!props.caps.canExport) {
      setMsg({ text: "Downloads are part of the Creator and Pro plans.", href: "/pricing", label: "See plans" });
      return;
    }
    setBusy(format);
    setMsg(null);
    try {
      await props.beforeExport();
      const res = await fetch(`/api/projects/${props.projectId}/export?format=${format}`);
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setMsg({ text: j.error ?? "Export failed", href: j.upgrade, label: j.upgrade ? "Upgrade" : undefined });
        return;
      }
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? `printloom.${format}`;
      a.click();
      URL.revokeObjectURL(a.href);
    } finally {
      setBusy(null);
    }
  }

  async function google() {
    if (!props.caps.googleConfigured) {
      setMsg({ text: "Google isn't configured on this server yet (add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET)." });
      return;
    }
    if (!props.caps.canGoogle) {
      setMsg({ text: "Open in Google Sheets is part of the paid plans.", href: "/pricing", label: "See plans" });
      return;
    }
    if (!props.caps.googleConnected) {
      window.open(`/api/google/connect?return=/app/projects/${props.projectId}`, "_self");
      return;
    }
    setBusy("google");
    setMsg(null);
    try {
      await props.beforeExport();
      const res = await fetch(`/api/projects/${props.projectId}/google-sheets`, { method: "POST" });
      const j = await res.json();
      if (res.ok) {
        window.open(j.url, "_blank", "noopener");
        setMsg({ text: "Created in your Google Drive.", href: j.url, label: "Open sheet" });
      } else if (j.connect) window.open(j.connect, "_self");
      else setMsg({ text: j.error ?? "Google Sheets export failed", href: j.upgrade, label: j.upgrade ? "Upgrade" : undefined });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="relative flex h-14 shrink-0 items-center gap-3 border-b border-line bg-white px-3">
      <Link href="/app" className="btn btn-ghost btn-sm" aria-label="Back to dashboard"><ArrowLeft size={16} /></Link>
      <input value={props.title} onChange={(e) => props.onTitle(e.target.value)} className="min-w-0 max-w-sm flex-1 rounded-md border border-transparent px-2 py-1 text-[15px] font-semibold outline-none hover:border-line focus:border-brand" aria-label="Product title" />
      <SaveBadge status={props.status} />
      <div className="ml-auto flex items-center gap-1">
        <button className="btn btn-ghost btn-sm" onClick={props.undo} disabled={!props.canUndo} title="Undo (⌘Z)"><Undo2 size={16} /></button>
        <button className="btn btn-ghost btn-sm" onClick={props.redo} disabled={!props.canRedo} title="Redo (⇧⌘Z)"><Redo2 size={16} /></button>
        <span className="mx-1 h-6 w-px bg-line" />
        {props.kind === "spreadsheet" && (
          <button className="btn btn-outline btn-sm" onClick={google} disabled={!!busy}>
            {busy === "google" ? <Loader2 size={14} className="animate-spin" /> : <SheetIcon size={14} className="text-mint" />} Open in Google Sheets {!props.caps.canGoogle && <Lock size={12} />}
          </button>
        )}
        {formats.map((f) => (
          <button key={f} className="btn btn-primary btn-sm" onClick={() => download(f)} disabled={!!busy} data-testid={`export-${f}`}>
            {busy === f ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} {f.toUpperCase()} {!props.caps.canExport && <Lock size={12} />}
          </button>
        ))}
      </div>
      {msg && (
        <div className="absolute right-3 top-14 z-50 mt-2 flex max-w-sm items-center gap-3 rounded-xl border border-line bg-white p-3 text-sm shadow-xl" role="status">
          <span>{msg.text}</span>
          {msg.href && <a href={msg.href} target={msg.href.startsWith("http") ? "_blank" : undefined} className="btn btn-dark btn-sm">{msg.label}</a>}
          <button className="text-muted" onClick={() => setMsg(null)} aria-label="Dismiss">×</button>
        </div>
      )}
    </div>
  );
}
