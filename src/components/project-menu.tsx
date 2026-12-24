"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Ellipsis } from "lucide-react";

const DELETED = "printloom:deleted";
interface Deleted { id: string; title: string; error?: string }
const tell = (detail: Deleted) => window.dispatchEvent(new CustomEvent<Deleted>(DELETED, { detail }));

export function ProjectMenu({ id, title, ready }: { id: string; title: string; ready: boolean }) {
  const router = useRouter();
  const menu = useRef<HTMLDetailsElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const close = (e: Event) => { if (menu.current?.open && !menu.current.contains(e.target as Node)) menu.current.open = false; };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  const send = async (url: string, method: string) => {
    setBusy(true);
    const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: method === "POST" ? "{}" : undefined }).catch(() => null);
    setBusy(false);
    if (menu.current) menu.current.open = false;
    return res;
  };
  const copy = async () => {
    const res = await send(`/api/projects/${id}/copy`, "POST");
    if (res?.ok) router.push(`/app/projects/${(await res.json()).id}`);
    else tell({ id, title, error: "The copy couldn't be made. Try again." });
  };
  const remove = async () => {
    const res = await send(`/api/projects/${id}`, "DELETE");
    tell(res?.ok ? { id, title } : { id, title, error: "It couldn't be deleted. Try again." });
    router.refresh();
  };
  return (
    <details ref={menu} className="absolute right-0 top-[244px] max-sm:top-[225px]" onKeyDown={(e) => { if (e.key === "Escape" && menu.current) { menu.current.open = false; menu.current.querySelector("summary")?.focus(); } }}>
      <summary className="btn btn-ghost btn-icon list-none" aria-label={`Actions for ${title}`}><Ellipsis size={18} /></summary>
      <div className="absolute right-0 z-20 mt-1 w-36 border-[1.5px] border-brand bg-white py-1">
        {ready && <button type="button" disabled={busy} onClick={copy} className="block w-full px-3 py-1.5 text-left hover:bg-brand-50 focus-visible:-outline-offset-2">Duplicate</button>}
        <button type="button" disabled={busy} onClick={remove} className="block w-full px-3 py-1.5 text-left hover:bg-brand-50 focus-visible:-outline-offset-2">Delete</button>
      </div>
    </details>
  );
}

/** Says what was deleted and offers it back. Lives outside the list, because the card itself is gone. */
export function UndoDelete() {
  const router = useRouter();
  const [last, setLast] = useState<Deleted | null>(null);
  useEffect(() => {
    const on = (e: Event) => setLast((e as CustomEvent<Deleted>).detail);
    window.addEventListener(DELETED, on);
    return () => window.removeEventListener(DELETED, on);
  }, []);
  useEffect(() => { if (!last) return; const t = setTimeout(() => setLast(null), 12_000); return () => clearTimeout(t); }, [last]);
  const undo = async () => {
    if (!last) return;
    const res = await fetch(`/api/projects/${last.id}?restore=1`, { method: "POST" }).catch(() => null);
    setLast(res?.ok ? null : { ...last, error: "It couldn't be brought back. Try again." });
    router.refresh();
  };
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
      {last && <div className="on-ink pointer-events-auto flex max-w-full items-center gap-4 rounded bg-brand px-4 py-2.5 text-white"><span className="truncate">{last.error ?? `Deleted ${last.title}`}</span>{!last.error && <button type="button" className="font-semibold underline underline-offset-2" onClick={undo}>Undo</button>}</div>}
    </div>
  );
}
