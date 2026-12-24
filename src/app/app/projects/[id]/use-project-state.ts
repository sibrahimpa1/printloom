"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Merge } from "@/lib/doc/diff";
import { EditHistory, outlivesPage, refusal, type Refusal } from "@/lib/edit-history";

export type SaveStatus = "saved" | "unsaved" | "saving" | "error" | "conflict" | Refusal;
export interface Conflict<S> { labels: string[]; theirs: S }

/**
 * Editor state with undo/redo and debounced autosave.
 * - Saves are serialized and carry the project version (optimistic concurrency).
 * - When another tab saved first, both sides are merged against the last shared copy.
 * - Pending changes are flushed with `keepalive` when the tab is hidden or closed.
 */
export function useProjectState<S extends { title: string }>(projectId: string, initial: S, initialVersion: number, merge: (base: S, mine: S, theirs: S) => Merge<S>) {
  const [spec, setSpecState] = useState<S>(initial);
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [conflict, setConflict] = useState<Conflict<S> | null>(null);
  const steps = useRef<EditHistory<S>>(null as never); steps.current ??= new EditHistory(initial);
  const version = useRef(initialVersion);
  const dirty = useRef(false);
  /** What the server and this tab last agreed on: the common ancestor for a merge. */
  const base = useRef(initial);
  const blocked = useRef(false);
  const saving = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveRef = useRef<(keepalive?: boolean) => Promise<void>>(async () => {});
  // Mirrors the history's sizes in state so the toolbar re-renders (refs are not read during render).
  const [history, setHistory] = useState({ undo: 0, redo: 0 });

  const schedule = useCallback((ms = 900) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void saveRef.current(), ms);
  }, []);

  /** Draw what the history holds now, and save it soon. */
  const changed = useCallback(() => {
    dirty.current = true;
    setSpecState(steps.current.now);
    setStatus((s) => (s === "conflict" && blocked.current ? s : "unsaved"));
    setHistory({ undo: steps.current.undoable, redo: steps.current.redoable });
    schedule();
  }, [schedule]);

  /** Show `next`, keeping what was there one undo away. */
  const replace = useCallback((next: S | ((now: S) => S)) => {
    const to = typeof next === "function" ? (next as (now: S) => S)(steps.current.now) : next;
    if (to === steps.current.now) return;
    steps.current.edit(to, { apart: true });
    changed();
  }, [changed]);

  const save = useCallback(async (keepalive = false) => {
    while (saving.current) await saving.current;
    if (!dirty.current || blocked.current) return;
    dirty.current = false;
    setStatus("saving");
    const sent = steps.current.now;
    const body = JSON.stringify({ version: version.current, spec: sent });
    saving.current = (async () => {
      try {
        const res = await fetch(`/api/projects/${projectId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body, keepalive: keepalive && outlivesPage(body) });
        const json = await res.json().catch(() => ({}));
        if (res.status === 409 && json.spec) {
          const theirs = json.spec as S;
          const labels = steps.current.absorb(base.current, theirs, merge);
          version.current = json.version;
          base.current = theirs;
          blocked.current = labels.length > 0;
          if (labels.length) { setConflict({ labels, theirs }); setStatus("conflict"); }
          changed();
          return;
        }
        const no = refusal(res.status);
        if (no) {
          dirty.current = true;
          setStatus(no);
          if (no === "signed-out") schedule(5000); // carries on after logging in again in another tab
          return;
        }
        if (!res.ok) throw new Error(json.error ?? res.statusText);
        version.current = json.version;
        base.current = sent;
        setStatus(dirty.current ? "unsaved" : "saved");
      } catch {
        dirty.current = true;
        setStatus("error");
        schedule(5000);
      } finally {
        saving.current = null;
      }
    })();
    await saving.current;
  }, [projectId, merge, changed, schedule]);
  useEffect(() => { saveRef.current = save; }, [save]);

  /** This tab's side is already on screen, with whatever was typed since; the other side is one step on. */
  const resolveConflict = useCallback((keep: "mine" | "theirs") => {
    if (!conflict) return;
    blocked.current = false;
    setConflict(null);
    if (keep === "theirs") steps.current.edit(conflict.theirs, { apart: true });
    changed();
  }, [conflict, changed]);

  const setSpec = useCallback((updater: S | ((s: S) => S)) => {
    const now = steps.current.now;
    const next = typeof updater === "function" ? (updater as (s: S) => S)(now) : updater;
    if (next === now) return;
    steps.current.edit(next);
    changed();
  }, [changed]);

  const undo = useCallback(() => { if (steps.current.undo()) changed(); }, [changed]);
  const redo = useCallback(() => { if (steps.current.redo()) changed(); }, [changed]);

  useEffect(() => {
    const flush = () => void save(true);
    const onVis = () => document.visibilityState === "hidden" && flush();
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const tag = (e.target as HTMLElement)?.tagName;
      if (!mod || tag === "INPUT" || tag === "TEXTAREA") return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
      if ((key === "z" && e.shiftKey) || key === "y") { e.preventDefault(); redo(); }
      if (key === "s") { e.preventDefault(); void save(); }
    };
    const onUnload = (e: BeforeUnloadEvent) => { if (dirty.current) { flush(); e.preventDefault(); } };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [save, undo, redo]);

  /** Persist UI position (page/block/mode) for "continue where you left off". */
  const saveEditorState = useCallback((state: Record<string, unknown>) => {
    void fetch(`/api/projects/${projectId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ version: version.current, editorState: state }), keepalive: true }).catch(() => {});
  }, [projectId]);

  return { spec, setSpec, replace, status, conflict, resolveConflict, undo, redo, canUndo: history.undo > 0, canRedo: history.redo > 0, save, saveEditorState };
}
