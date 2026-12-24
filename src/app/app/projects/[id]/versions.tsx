"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, RotateCcw } from "lucide-react";
import { Problem, Text } from "./ui";

interface Version { id: string; name: string | null; number: number; createdAt: string }

export function useVersions<S>(projectId: string, active: boolean, save: () => Promise<void>) {
  const router = useRouter();
  const [list, setList] = useState<Version[] | null>(null);
  const [picked, setPicked] = useState<{ version: Version; spec: S } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = `/api/projects/${projectId}`;

  const ask = useCallback(async (url: string, body?: object) => {
    setError(null);
    const res = await fetch(url, body && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (res?.ok) return json;
    setError(json?.error ?? "Couldn't reach the server. Try again.");
    return null;
  }, []);
  const load = useCallback(async () => { const j = await ask(`${base}/versions`); if (j) setList(j.versions); }, [ask, base]);
  useEffect(() => { if (active) void save().then(load); }, [active, save, load]);

  const pick = async (v: Version) => { const j = await ask(`${base}/versions/${v.id}`); if (j) setPicked({ version: v, spec: j.spec }); };
  const name = async (text: string) => {
    await save();
    const ok = await ask(`${base}/versions`, { name: text });
    if (ok) await load();
    return !!ok;
  };
  const copy = async () => { const j = await ask(`${base}/copy`, { versionId: picked?.version.id }); if (j) router.push(`/app/projects/${j.id}`); };
  return { list, picked, pick, name, copy, error };
}

export const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const versionTitle = (v: Version) => v.name ?? when(v.createdAt);

export function VersionsPanel({ v, onRestore }: { v: ReturnType<typeof useVersions<unknown>>; onRestore: () => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    if (await v.name(name.trim())) setName("");
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <form className="flex items-end gap-2" onSubmit={submit}>
        <div className="flex-1"><Text label="Name this version" value={name} maxLength={80} onText={setName} /></div>
        <button className="btn btn-outline" disabled={busy || !name.trim()}>Save</button>
      </form>
      {v.error && <Problem>{v.error}</Problem>}
      {v.picked && (
        <div className="flex gap-2">
          <button type="button" className="btn btn-primary btn-sm" onClick={onRestore}><RotateCcw size={15} aria-hidden />Restore</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={v.copy}><Copy size={15} aria-hidden />Open as copy</button>
        </div>
      )}
      {!v.list ? !v.error && <p className="text-muted" role="status">Loading</p> : v.list.length ? (
        <ul className="space-y-2">
          {v.list.map((x) => (
            <li key={x.id}>
              <button type="button" aria-pressed={v.picked?.version.id === x.id} onClick={() => v.pick(x)} className="well flex min-h-11 w-full items-center justify-between gap-3 !px-3.5 !py-2 text-left transition-colors hover:border-[#cdb6f7] aria-pressed:border-brand aria-pressed:bg-brand-50 aria-pressed:text-brand-600">
                <span className={`truncate ${x.name ? "font-semibold" : ""}`}>{versionTitle(x)}</span>
                {x.name && <span className="shrink-0 text-[12px] tabular-nums text-muted">{when(x.createdAt)}</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="text-muted">No earlier versions yet.</p>}
    </div>
  );
}
