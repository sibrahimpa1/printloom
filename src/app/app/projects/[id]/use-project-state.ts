"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type SaveStatus = "saved" | "unsaved" | "saving" | "error" | "conflict";

/**
 * Editor state with undo/redo and debounced autosave.
 * - Typing bursts are grouped into one undo step (600 ms window).
 * - Saves are serialized and carry the project version (optimistic concurrency).
 * - Pending changes are flushed with `keepalive` when the tab is hidden/closed.
 */
export function useProjectState<S extends { title: string }>(projectId: string, initial: S, initialVersion: number) {
  const [spec, setSpecState] = useState<S>(initial);
  const [status, setStatus] = useState<SaveStatus>("saved");
  const past = useRef<S[]>([]);
  const future = useRef<S[]>([]);
  const lastPush = useRef(0);
  const version = useRef(initialVersion);
  const dirty = useRef(false);
  const latest = useRef(spec);
  const saving = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Mirrors the history stack sizes in state so the toolbar re-renders (refs are not read during render).
  const [history, setHistory] = useState({ undo: 0, redo: 0 });
  const syncHistory = useCallback(() => setHistory({ undo: past.current.length, redo: future.current.length }), []);

  const save = useCallback(async (keepalive = false) => {
    if (!dirty.current) return;
    if (saving.current) await saving.current;
    if (!dirty.current) return;
    dirty.current = false;
    setStatus("saving");
    const body = JSON.stringify({ version: version.current, spec: latest.current });
    saving.current = (async () => {
      try {
        const res = await fetch(`/api/projects/${projectId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body, keepalive: keepalive && body.length < 60_000 });
        const json = await res.json().catch(() => ({}));
        if (res.status === 409) {
          setStatus("conflict");
          return;
        }
        if (!res.ok) throw new Error(json.error ?? res.statusText);
        version.current = json.version;
        setStatus(dirty.current ? "unsaved" : "saved");
      } catch {
        dirty.current = true;
        setStatus("error");
      } finally {
        saving.current = null;
      }
    })();
    await saving.current;
  }, [projectId]);

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), 900);
  }, [save]);

  const setSpec = useCallback((updater: S | ((s: S) => S)) => {
    setSpecState((prev) => {
      const next = typeof updater === "function" ? (updater as (s: S) => S)(prev) : updater;
      if (next === prev) return prev;
      const now = Date.now();
      if (now - lastPush.current > 600) {
        past.current.push(prev);
        if (past.current.length > 100) past.current.shift();
        lastPush.current = now;
      }
      future.current = [];
      latest.current = next;
      dirty.current = true;
      return next;
    });
    setStatus("unsaved");
    schedule();
    syncHistory();
  }, [schedule, syncHistory]);

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(latest.current);
    latest.current = prev;
    dirty.current = true;
    lastPush.current = 0;
    setSpecState(prev);
    setStatus("unsaved");
    schedule();
    syncHistory();
  }, [schedule, syncHistory]);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(latest.current);
    latest.current = next;
    dirty.current = true;
    setSpecState(next);
    setStatus("unsaved");
    schedule();
    syncHistory();
  }, [schedule, syncHistory]);

  useEffect(() => {
    const flush = () => void save(true);
    const onVis = () => document.visibilityState === "hidden" && flush();
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const tag = (e.target as HTMLElement)?.tagName;
      if (!mod || tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
      if ((e.key === "z" && e.shiftKey) || e.key === "y") { e.preventDefault(); redo(); }
      if (e.key === "s") { e.preventDefault(); void save(); }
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

  /** Persist UI position (page/block/tab) for "continue where you left off". */
  const saveEditorState = useCallback((state: Record<string, unknown>) => {
    void fetch(`/api/projects/${projectId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ version: version.current, editorState: state }), keepalive: true }).catch(() => {});
  }, [projectId]);

  return { spec, setSpec, status, undo, redo, canUndo: history.undo > 0, canRedo: history.redo > 0, save, saveEditorState };
}
