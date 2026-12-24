"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import type { DocSpec, Variable } from "@/lib/doc/types";
import { CsvError, OLD_ENCODINGS, decodeList, fileNames, matchColumns, parseCsv, personalise, rowValues, type Fitted, type OldEncoding, type Table } from "@/lib/doc/personalise";
import { runTitle, textsOf, tokensIn, variableName, variablesUsed } from "@/lib/doc/text";
import { layoutOf } from "@/lib/doc/impose";
import type { Measure } from "./layout-frame";
import type { Capabilities } from "./editor-frame";
import { PageThumb } from "./thumb";
import { SAMPLE_LIST } from "./sample-list";
import { Choice, Field, IconButton, Problem, Text } from "./ui";

export type Output = "zip" | "pdf" | "sheets";
export interface Run { id: string; status: "queued" | "running" | "done" | "failed"; output: Output; total: number; done: number; problems: number; error: string | null }
export interface List { table: Table; mapping: Record<string, number>; /** Set when the file doesn't say which alphabet it uses. */ file?: { data: Uint8Array; guess: OldEncoding } }
export type Fits = (Fitted | undefined)[];

/** Lay out every customer's copy in the browser, a few at a time, so problems show before anything is printed. */
export function useFits(spec: DocSpec, list: List | null, active: boolean, measure: Measure): Fits {
  const [state, setState] = useState<{ key: unknown; fits: Fits }>({ key: null, fits: [] });
  const key = useMemo(() => ({ spec, list }), [spec, list]);
  useEffect(() => {
    if (!active || !list) return;
    let live = true;
    const timer = setTimeout(async () => {
      const fits: Fits = [];
      for (let i = 0; i < list.table.rows.length; i++) {
        fits[i] = await personalise(spec, rowValues(list.table, list.mapping, i), measure);
        if (!live) return;
        if (i % 6 === 5 || i === list.table.rows.length - 1) { setState({ key, fits: [...fits] }); await new Promise((r) => setTimeout(r)); }
      }
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [spec, list, active, measure, key]);
  return state.key === key ? state.fits : [];
}

const MAX_FILE = 2_000_000;

export function PersonalisePanel({ projectId, spec, setVariables, list, setList, fits, caps, save }: {
  projectId: string; spec: DocSpec; setVariables: (v: Variable[]) => void; list: List | null; setList: (l: List | null) => void; fits: Fits; caps: Capabilities; save: () => Promise<void>;
}) {
  const variables = spec.variables ?? [];
  const used = variablesUsed(spec);
  const names = [...new Set([...variables.map((v) => v.name), ...used])];
  const [draft, setDraft] = useState("");
  const [paste, setPaste] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pattern, setPattern] = useState(() => `${spec.title.replace(/\{\{.*?\}\}/g, "").trim()} ${used[0] ? `{{${used[0]}}}` : ""}`.trim());
  const [output, setOutput] = useState<Output>("zip");
  const [busy, setBusy] = useState(false);
  const { runs, reload } = useRuns(projectId);

  const read = (text: string, file?: List["file"]) => {
    setError(null);
    try {
      const table = parseCsv(text);
      setList({ table, mapping: matchColumns(names, table.headers), file });
      setPaste("");
    } catch (e) {
      if (!(e instanceof CsvError)) throw e;
      setError(e.message);
    }
  };
  const open = (data: Uint8Array, as?: OldEncoding) => {
    const { text, guess } = decodeList(data, navigator.language, as);
    read(text, guess ? { data, guess } : undefined);
  };
  const setSample = (name: string, sample: string) => setVariables(variables.some((v) => v.name === name) ? variables.map((v) => (v.name === name ? { name, sample } : v)) : [...variables, { name, sample }]);
  const print = async () => {
    if (!list) return;
    setBusy(true);
    setError(null);
    try {
      await save();
      if (caps.print) { await caps.print(fits.flatMap((f) => (f ? [f.spec] : [])), { title: runTitle(spec) }); return setBusy(false); }
      setError(await startRun(projectId, list, pattern, output));
      await reload();
    } catch { setError("Couldn't reach the server. Try again."); }
    setBusy(false);
  };
  const problems = fits.filter((f) => f?.status === "problem").length;
  const running = runs.some((r) => r.status === "queued" || r.status === "running");
  const n = list?.table.rows.length ?? 0;

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h2 className="subtitle">Variables</h2>
        {names.length > 0 && (
          <table className="w-full">
            <thead className="sr-only"><tr><th>Variable</th><th>Sample</th><th>Remove</th></tr></thead>
            <tbody>
              {names.map((name) => (
                <tr key={name}>
                  <td className="max-w-28 truncate py-1 pr-2 text-[13px] font-medium" title={`{{${name}}}`}>{`{{${name}}}`}</td>
                  <td className="py-1"><input className="input" aria-label={`Sample for ${name}`} placeholder="Sample" maxLength={300} value={variables.find((v) => v.name === name)?.sample ?? ""} onChange={(e) => setSample(name, e.target.value)} /></td>
                  <td className="w-8">{!used.includes(name) && <IconButton label={`Remove ${name}`} onClick={() => setVariables(variables.filter((v) => v.name !== name))}><X size={15} /></IconButton>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); const name = variableName(draft); if (name && !names.includes(name)) setVariables([...variables, { name, sample: "" }]); setDraft(""); }}>
          <div className="flex-1"><Text label="New variable" value={draft} maxLength={40} placeholder="first name" onText={setDraft} /></div>
          <button className="btn btn-outline" disabled={!variableName(draft)}>Add</button>
        </form>
      </section>

      {used.length > 0 && (
        <section className="space-y-3">
          <h2 className="subtitle">Customers</h2>
          {list ? (<>
            <div className="flex items-center justify-between"><span className="badge badge-brand tabular-nums">{n} {n === 1 ? "row" : "rows"}</span><button type="button" className="link" onClick={() => setList(null)}>Use another list</button></div>
            {list.file && <Choice label="Alphabet of the file" value={list.file.guess} options={OLD_ENCODINGS.map(([id, label]) => [id, label])} onChoose={(as) => open(list.file!.data, as)} />}
            {used.map((v) => (
              <Choice key={v} label={v.replace(/_/g, " ")} value={String(list.mapping[v] ?? -1)} options={[["-1", "No column"], ...list.table.headers.map((h, i) => [String(i), h || `Column ${i + 1}`] as [string, string])]} onChoose={(c) => setList({ ...list, mapping: { ...list.mapping, [v]: Number(c) } })} />
            ))}
            {!caps.print && (<><Text label="File name" value={pattern} maxLength={120} onText={setPattern} />
            <p className="truncate text-[13px] text-muted">{fileNames(pattern, [rowValues(list.table, list.mapping, 0)])[0]}.pdf</p>
            <Choice label="Download as" value={output} options={[["zip", "One PDF each, zipped"], ["pdf", "One PDF for all"], ["sheets", `Print sheets, ${LAYOUT_NAME[layoutOf(spec).kind]}`]]} onChoose={setOutput} /></>)}
            {caps.canExport && n <= caps.maxCopies
              ? <button type="button" className="btn btn-primary w-full" onClick={print} disabled={busy || running || (!!caps.print && fits.length < n)}>{running ? "Printing" : `Print ${n} ${n === 1 ? "copy" : "copies"}`}</button>
              : <a className="btn btn-primary w-full" href="/pricing">{caps.canExport ? `Print more than ${caps.maxCopies} with Pro` : "See plans to print"}</a>}
            {problems > 0 && <p className="badge badge-warn !whitespace-normal" role="status">{problems} {problems === 1 ? "copy needs" : "copies need"} a look first.</p>}
          </>) : (<>
            <Field label="CSV file">{(id) => (
              <input id={id} type="file" accept=".csv,.tsv,.txt,text/csv" className="file" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; e.target.value = ""; if (f.size > MAX_FILE) setError("Use a file under 2 MB."); else open(new Uint8Array(await f.arrayBuffer())); }} />
            )}</Field>
            <Text label="Or paste rows, with headings" long={5} value={paste} onText={setPaste} />
            <button type="button" className="btn btn-outline w-full" onClick={() => read(paste)} disabled={!paste.trim()}>Use these rows</button>
            {caps.demo && <button type="button" className="btn btn-ghost w-full !text-brand-600" onClick={() => read(SAMPLE_LIST)}>Try a sample list</button>}
          </>)}
          {error && <Problem>{error}</Problem>}
        </section>
      )}

      {runs.length > 0 && (
        <section>
          <h2 className="subtitle pb-1">Runs</h2>
          <ul>{runs.map((r) => <RunRow key={r.id} run={r} reload={reload} />)}</ul>
        </section>
      )}
    </div>
  );
}

const LAYOUT_NAME = { booklet: "booklets", two: "2 a sheet", four: "4 a sheet" };

/** Start printing a list on the server. Returns what went wrong, if anything did. */
export async function startRun(projectId: string, list: List, pattern: string, output: Output): Promise<string | null> {
  const rows = list.table.rows.map((_, i) => rowValues(list.table, list.mapping, i));
  const res = await fetch(`/api/projects/${projectId}/batches`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ rows, pattern, output }) });
  return res.ok ? null : (await res.json().catch(() => null))?.error ?? "The run couldn't start. Try again.";
}

export function useRuns(projectId: string) {
  const [runs, setRuns] = useState<Run[]>([]);
  const reload = useCallback(async () => {
    const res = await fetch(`/api/projects/${projectId}/batches`).catch(() => null);
    if (res?.ok) setRuns((await res.json()).batches);
  }, [projectId]);
  const busy = runs.some((r) => r.status === "queued" || r.status === "running");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- state arrives with the response
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(reload, 1200);
    return () => clearInterval(t);
  }, [busy, reload]);
  return { runs, reload };
}

export function RunRow({ run, reload }: { run: Run; reload: () => Promise<void> }) {
  const going = run.status === "queued" || run.status === "running";
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => { if (going) row.current?.scrollIntoView({ block: "nearest" }); }, [going]);
  return (
    <li ref={row} className="well mt-2 scroll-mb-4 !py-2.5">
      <div className="flex items-center justify-between gap-3">
        <span className="tabular-nums">{run.total} {run.total === 1 ? "copy" : "copies"}{run.output === "pdf" ? ", one PDF" : run.output === "sheets" ? ", print sheets" : ""}</span>
        {run.status === "done" && <a className="link" href={`/api/batches/${run.id}`} download>Download</a>}
        {going && <button type="button" className="link" onClick={async () => { await fetch(`/api/batches/${run.id}`, { method: "DELETE" }).catch(() => {}); await reload(); }}>Cancel</button>}
      </div>
      {going && <progress className="progress mt-1.5" max={run.total} value={run.done} aria-label="Copies printed" />}
      {going && <p className="text-[13px] tabular-nums text-muted" role="status">{run.status === "queued" ? "Waiting" : `${run.done} of ${run.total}`}</p>}
      {run.status === "failed" && <p className="text-[13px] text-alert">{run.error}</p>}
      {run.status === "done" && run.problems > 0 && <p className="text-[13px] text-warn">{run.problems} with a problem</p>}
    </li>
  );
}

const PER_PAGE = 12;

export function CopiesGrid({ spec, list, fits }: { spec: DocSpec; list: List; fits: Fits }) {
  const [only, setOnly] = useState(false);
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const total = list.table.rows.length;
  const first = Math.max(0, spec.pages.findIndex((p) => p.blocks.some((b) => textsOf(b).some((t) => tokensIn(t).length))));
  const look = fits.flatMap((f, i) => (f && f.status !== "ok" ? [i] : []));
  const shown = only ? look : Array.from({ length: total }, (_, i) => i);
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE)), page = Math.min(at, pages - 1);
  const label = (i: number) => list.table.rows[i].find(Boolean) ?? `Row ${i + 1}`;
  useEffect(() => { if (open !== null) dialog.current?.showModal(); }, [open]);
  const opened = open !== null ? fits[open] : undefined;
  return (
    <div className="stage h-full overflow-y-auto p-4 md:p-6" data-testid="copies">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="seg" role="group" aria-label="Show">
          <button type="button" aria-pressed={!only} onClick={() => { setOnly(false); setAt(0); }}>All {total}</button>
          <button type="button" aria-pressed={only} onClick={() => { setOnly(true); setAt(0); }}>To check {look.length}</button>
        </div>
        {fits.length < total && <span className="badge badge-brand tabular-nums" role="status">Checking {fits.length} of {total}</span>}
        {pages > 1 && (
          <span className="ml-auto flex items-center gap-2 tabular-nums">
            <button type="button" className="btn btn-outline btn-sm" disabled={page === 0} onClick={() => setAt(page - 1)}>Previous</button>{page + 1} of {pages}
            <button type="button" className="btn btn-outline btn-sm" disabled={page >= pages - 1} onClick={() => setAt(page + 1)}>Next</button>
          </span>
        )}
      </div>
      {!shown.length && <div className="card mx-auto grid max-w-sm justify-items-center gap-3 !py-10"><span className="coin coin-ok"><Check size={19} aria-hidden /></span><p className="subtitle">Every copy fits</p></div>}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-4">
        {shown.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map((i) => {
          const f = fits[i];
          return (
            <li key={i}>
              <button type="button" className="card grid h-full w-full justify-items-center !rounded-2xl !p-3.5 text-left transition-shadow hover:shadow-pop" onClick={() => setOpen(i)} disabled={!f} aria-label={`${label(i)}: open`}>
                {f ? <PageThumb spec={f.spec} page={first} width={118} /> : <span className="paper" style={{ width: 118, height: 153 }} />}
                <span className="mt-3 w-full truncate font-semibold">{label(i)}</span>
                <span className={`badge mt-1.5 w-fit max-w-full justify-self-start !whitespace-normal !rounded-xl ${!f ? "" : f.status === "problem" ? "badge-alert" : f.note ? "badge-brand" : "badge-ok"}`}>{f ? f.note ?? "Fits" : "Checking"}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <dialog ref={dialog} onClose={() => setOpen(null)} aria-label={open !== null ? label(open) : undefined} className="m-auto max-h-[90dvh] w-[min(760px,94vw)] rounded-3xl bg-white p-6 text-ink shadow-pop backdrop:bg-ink/45">
        {opened && open !== null && (<>
          <div className="mb-4 flex items-center justify-between gap-4"><h2 className="text-[20px] font-semibold tracking-tight">{label(open)}</h2><button type="button" className="btn btn-outline btn-sm" onClick={() => dialog.current?.close()}>Close</button></div>
          <div className="stage flex flex-wrap justify-center gap-6 rounded-2xl p-6">{opened.spec.pages.map((p, i) => <PageThumb key={p.id} spec={opened.spec} page={i} width={opened.spec.pages.length > 1 ? 210 : 320} />)}</div>
        </>)}
      </dialog>
    </div>
  );
}
