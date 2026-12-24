"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Merge } from "@/lib/doc/diff";

export type SaveStatus = "saved" | "unsaved" | "saving" | "error" | "refused" | "conflict";
export interface Conflict<S> { labels: string[]; mine: S; theirs: S }

/**
 * Editor state with undo/redo and debounced autosave.
 * - Typing bursts are grouped into one undo step (600 ms window).
 * - Saves are serialized and carry the project version (optimistic concurrency).
 * - When another tab saved first, both sides are merged against the last shared copy.
 * - Pending changes are flushed with `keepalive` when the tab is hidden or closed.
 */
export function useProjectState<S extends { title: string }>(projectId: string, initial: S, initialVersion: number, merge: (base: S, mine: S, theirs: S) => Merge<S>) {
  const [spec, setSpecState] = useState<S>(initial);
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [conflict, setConflict] = useState<Conflict<S> | null>(null);
  const past = useRef<S[]>([]);
  const future = useRef<S[]>([]);
  const lastPush = useRef(0);
  const version = useRef(initialVersion);
  const dirty = useRef(false);
  const latest = useRef(spec);
  /** What the server and this tab last agreed on: the common ancestor for a merge. */
  const base = useRef(initial);
  const blocked = useRef(false);
  const saving = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveRef = useRef<(keepalive?: boolean) => Promise<void>>(async () => {});
  // Mirrors the history stack sizes in state so the toolbar re-renders (refs are not read during render).
  const [history, setHistory] = useState({ undo: 0, redo: 0 });
  const syncHistory = useCallback(() => setHistory({ undo: past.current.length, redo: future.current.length }), []);

  const schedule = useCallback((ms = 900) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void saveRef.current(), ms);
  }, []);

  /** Show `next`, keeping what was there one undo away. */
  const show = useCallback((next: S) => {
    past.current.push(latest.current);
    future.current = [];
    lastPush.current = 0;
    latest.current = next;
    dirty.current = true;
    setSpecState(next);
    setStatus("unsaved");
    schedule();
    syncHistory();
  }, [schedule, syncHistory]);

  const save = useCallback(async (keepalive = false) => {
    while (saving.current) await saving.current;
    if (!dirty.current || blocked.current) return;
    dirty.current = false;
    setStatus("saving");
    const sent = latest.current;
    const body = JSON.stringify({ version: version.current, spec: sent });
    saving.current = (async () => {
      try {
        const res = await fetch(`/api/projects/${projectId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body, keepalive: keepalive && body.length < 60_000 });
        const json = await res.json().catch(() => ({}));
        if (res.status === 409 && json.spec) {
          const theirs = json.spec as S;
          const merged = merge(base.current, latest.current, theirs);
          version.current = json.version;
          base.current = theirs;
          if (merged.conflicts.length) {
            blocked.current = true;
            dirty.current = true;
            setConflict({ labels: merged.conflicts, mine: merged.spec, theirs });
            setStatus("conflict");
          } else show(merged.spec);
          return;
        }
        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
          dirty.current = true;
          setStatus("refused");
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
  }, [projectId, merge, show, schedule]);
  useEffect(() => { saveRef.current = save; }, [save]);

  const resolveConflict = useCallback((keep: "mine" | "theirs") => {
    if (!conflict) return;
    blocked.current = false;
    setConflict(null);
    show(conflict[keep]);
  }, [conflict, show]);

  const setSpec = useCallback((updater: S | ((s: S) => S)) => {
    const prev = latest.current;
    const next = typeof updater === "function" ? (updater as (s: S) => S)(prev) : updater;
    if (next === prev) return;
    const now = Date.now();
    if (now - lastPush.current > 600) {
      past.current.push(prev);
      if (past.current.length > 100) past.current.shift();
      lastPush.current = now;
    }
    future.current = [];
    latest.current = next;
    dirty.current = true;
    setSpecState(next);
    setStatus((s) => (s === "conflict" ? s : "unsaved"));
    schedule();
    syncHistory();
  }, [schedule, syncHistory]);

  const step = useCallback((from: typeof past, to: typeof past) => {
    const next = from.current.pop();
    if (!next) return;
    to.current.push(latest.current);
    latest.current = next;
    dirty.current = true;
    lastPush.current = 0;
    setSpecState(next);
    setStatus((s) => (s === "conflict" ? s : "unsaved"));
    schedule();
    syncHistory();
  }, [schedule, syncHistory]);
  const undo = useCallback(() => step(past, future), [step]);
  const redo = useCallback(() => step(future, past), [step]);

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

  return { spec, setSpec, replace: show, status, conflict, resolveConflict, undo, redo, canUndo: history.undo > 0, canRedo: history.redo > 0, save, saveEditorState };
}
