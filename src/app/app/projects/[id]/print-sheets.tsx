"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Columns2, Grid2x2, RotateCw } from "lucide-react";
import { MAX_SHEET_PAGES, TOO_MANY_PAGES, layoutOf, paperName, plainSheets, planSheets, type SheetPlan, type Slot } from "@/lib/doc/impose";
import { renderSheetsHtml } from "@/lib/doc/render-html";
import { runTitle } from "@/lib/doc/text";
import type { DocSpec, PrintLayout } from "@/lib/doc/types";
import { assetUrl } from "@/lib/urls";
import type { Capabilities } from "./editor-frame";
import { saveFile } from "./save-file";
import { startRun, useRuns, RunRow, type Fits, type List } from "./personalise";
import { Field, Problem } from "./ui";

/** What goes on the sheets: one design several times, or a finished copy for every customer. */
export interface Job { layout: PrintLayout; plan: SheetPlan; copies: (DocSpec | undefined)[]; list: List | null; count: number }

export function useJob(spec: DocSpec, shown: DocSpec, list: List | null, fits: Fits): Job {
  const paper = useMemo(() => {
    const layout = layoutOf(spec), count = list ? list.table.rows.length : layout.copies;
    // More pages than can be printed aren't worth planning; the panel says why.
    const plan = planSheets(spec.pages.length, Math.min(count, Math.max(1, Math.floor(MAX_SHEET_PAGES / spec.pages.length))), layout, spec.theme.pageSize);
    return { layout, plan, count };
  }, [spec, list]);
  const copies = useMemo(() => (list ? list.table.rows.map((_, i) => fits[i]?.spec) : [shown]), [shown, list, fits]);
  return { ...paper, copies, list };
}

const KINDS = [["booklet", "Booklet", BookOpen], ["two", "2 a sheet", Columns2], ["four", "4 a sheet", Grid2x2]] as const;

export function PrintPanel({ projectId, spec, job, list, setLayout, setListed, caps, save }: {
  projectId: string; spec: DocSpec; job: Job; list: List | null; setLayout: (l: PrintLayout) => void; setListed: (on: boolean) => void; caps: Capabilities; save: () => Promise<void>;
}) {
  const { layout, plan, count } = job;
  const set = (patch: Partial<PrintLayout>) => setLayout({ ...layout, ...patch });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; upgrade?: string } | null>(null);
  const { runs, reload } = useRuns(projectId);
  const printing = runs.some((r) => r.status === "queued" || r.status === "running");
  const n = plan.sheets.length, usual = plainSheets(spec.pages.length, count, plan);
  const size = spec.theme.baseSize * plan.scale * Math.min(...spec.pages.map((p) => p.fit ?? 1));
  const tooMany = count * spec.pages.length > MAX_SHEET_PAGES;
  const waiting = job.copies.some((c) => !c);

  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await save();
      if (caps.print) await caps.print(job.copies as DocSpec[], { plan, title: runTitle(job.list ? spec : job.copies[0]!) });
      else if (job.list) {
        const no = await startRun(projectId, job.list, "", "sheets");
        if (no) setError({ text: no });
        await reload();
      } else {
        const res = await fetch(`/api/projects/${projectId}/export?format=pdf&sheets=1`);
        if (res.ok) await saveFile(res, "sheets.pdf");
        else { const j = await res.json().catch(() => ({})); setError({ text: j.error ?? "The file couldn't be made. Try again.", upgrade: j.upgrade }); }
      }
    } catch { setError({ text: "Couldn't reach the server. Try again." }); }
    setBusy(false);
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Layout">
        {KINDS.map(([kind, label, Icon]) => (
          <button key={kind} type="button" aria-pressed={layout.kind === kind} onClick={() => set({ kind, ...(kind === "booklet" ? { sides: 2 as const } : {}) })} className="grid min-h-[76px] place-items-center content-center gap-1.5 rounded-xl border border-line-2 p-2 text-[13px] transition-colors hover:border-[#bda9e6] aria-pressed:border-brand aria-pressed:bg-brand-50 aria-pressed:font-medium aria-pressed:text-brand-600">
            <Icon size={22} strokeWidth={1.7} aria-hidden />{label}
          </button>
        ))}
      </div>
      <Seg label="Paper" value={layout.paper} options={[["same", paperName(spec.theme.pageSize, "same")], ["double", paperName(spec.theme.pageSize, "double")]]} onChoose={(paper) => set({ paper })} />
      {layout.kind !== "booklet" && <Seg label="Print on" value={layout.sides} options={[[2, "Both sides"], [1, "One side"]]} onChoose={(sides) => set({ sides })} />}
      {list && <Seg label="Print" value={job.list ? "list" : "one"} options={[["list", `${list.table.rows.length} from the list`], ["one", "This design"]]} onChoose={(v) => setListed(v === "list")} />}
      {!job.list && <CopyCount value={layout.copies} onValue={(copies) => set({ copies })} />}

      <section className="well" aria-label="Paper needed">
        <p className="flex items-baseline gap-2"><span className="figure" data-testid="sheet-count">{n}</span><span>{n === 1 ? "sheet" : "sheets"} of {plan.paper}</span></p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {layout.paper === "same" && usual > n && <span className="badge badge-ok">instead of {usual}</span>}
          {plan.flip && <span className="badge badge-brand">Flip on {plan.flip} edge</span>}
          <span className={`badge ${size < 7 ? "badge-warn" : ""}`}>Text {size.toFixed(1)} pt</span>
        </div>
      </section>

      {caps.canExport && (!job.list || count <= caps.maxCopies)
        ? <button type="button" className="btn btn-primary w-full" onClick={go} disabled={busy || tooMany || (!!job.list && (printing || (!!caps.print && waiting)))}>{busy || (job.list && printing) ? "Preparing" : `${caps.print ? "Print" : "Download"} ${n} ${n === 1 ? "sheet" : "sheets"}`}</button>
        : <a className="btn btn-primary w-full" href="/pricing">{caps.canExport ? `Print more than ${caps.maxCopies} with Pro` : "See plans to print"}</a>}
      {tooMany && <Problem>{TOO_MANY_PAGES}</Problem>}
      {error && <Problem>{error.text}{error.upgrade && <> <a className="link" href={error.upgrade}>See plans</a></>}</Problem>}
      {runs.some((r) => r.output === "sheets") && <ul aria-label="Runs">{runs.filter((r) => r.output === "sheets").map((r) => <RunRow key={r.id} run={r} reload={reload} />)}</ul>}
    </div>
  );
}

function Seg<T extends string | number>({ label, value, options, onChoose }: { label: string; value: T; options: [T, string][]; onChoose: (v: T) => void }) {
  return (
    <div>
      <span className="label">{label}</span>
      <div className="seg flex w-full" role="group" aria-label={label}>{options.map(([v, text]) => <button key={v} type="button" className="min-w-0 flex-1 !px-2" aria-pressed={value === v} onClick={() => onChoose(v)}>{text}</button>)}</div>
    </div>
  );
}

/** Can be empty while somebody types; the last whole number counts. */
function CopyCount({ value, onValue }: { value: number; onValue: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Field label="Copies">{(id) => (
      <input id={id} type="number" inputMode="numeric" min={1} max={500} className="input" value={draft ?? value} onBlur={() => setDraft(null)}
        onChange={(e) => { setDraft(e.target.value); const n = Math.trunc(Number(e.target.value)); if (n >= 1) onValue(Math.min(500, n)); }} />
    )}</Field>
  );
}

const PER_PAGE = 6;

/** The sheets as they leave the printer. Turning one over shows what lands behind it. */
export function SheetsGrid({ job }: { job: Job }) {
  const { plan, copies, list } = job;
  const [turned, setTurned] = useState<{ all: boolean; one: Set<number> }>({ all: false, one: new Set() });
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const seen = new ResizeObserver(([e]) => setRoom(e.contentRect.width));
    seen.observe(box.current!);
    return () => seen.disconnect();
  }, []);
  const total = plan.sheets.length, pages = Math.ceil(total / PER_PAGE), page = Math.min(at, pages - 1);
  const wide = plan.w > plan.h, gap = 28;
  const least = wide ? 280 : 200, most = wide ? 460 : 330;
  const across = Math.max(1, Math.min(total, wide ? 3 : 4, Math.floor((room + gap) / (least + gap))));
  const width = Math.floor(Math.min(most, (room - gap * (across - 1)) / across));
  const isBack = (i: number) => !!plan.flip && turned.all !== turned.one.has(i);
  const name = (s: Slot) => (list ? list.table.rows[s.copy].find(Boolean) ?? `Row ${s.copy + 1}` : s.page === null ? "Blank" : `Page ${s.page + 1}`);
  return (
    <div className="stage h-full overflow-y-auto p-4 md:p-6" data-testid="sheets">
      <div className="mb-5 flex min-h-9 flex-wrap items-center gap-3">
        {plan.flip && <div className="seg" role="group" aria-label="Side">{([[false, "Fronts"], [true, "Backs"]] as const).map(([all, label]) => <button key={label} type="button" aria-pressed={!turned.one.size && turned.all === all} onClick={() => setTurned({ all, one: new Set() })}>{label}</button>)}</div>}
        {pages > 1 && (
          <span className="ml-auto flex items-center gap-2 tabular-nums">
            <button type="button" className="btn btn-outline btn-sm" disabled={page === 0} onClick={() => setAt(page - 1)}>Previous</button>{page + 1} of {pages}
            <button type="button" className="btn btn-outline btn-sm" disabled={page >= pages - 1} onClick={() => setAt(page + 1)}>Next</button>
          </span>
        )}
      </div>
      <div ref={box}>
        {room > 0 && (
          <ul className="flex flex-wrap justify-center" style={{ gap }}>
            {plan.sheets.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map((s, k) => {
              const i = page * PER_PAGE + k, back = isBack(i);
              const face = (slots: Slot[], behind: boolean) => <Face copies={copies} plan={plan} sheet={i} back={behind} width={width} slots={slots} name={name} hidden={behind !== back} />;
              return (
                <li key={i} style={{ width }}>
                  <button type="button" className="turn" data-back={back} disabled={!s.back} style={{ width, height: (width * plan.h) / plan.w }} aria-label={`Sheet ${i + 1}, ${back ? "back" : "front"}${s.back ? ": turn over" : ""}`}
                    onClick={() => setTurned((t) => { const one = new Set(t.one); if (!one.delete(i)) one.add(i); return { ...t, one }; })}>
                    <span>{face(s.front, false)}{s.back && face(s.back, true)}</span>
                  </button>
                  <p className="mt-3 flex items-center justify-center gap-2 text-[13px]"><span className="font-medium">Sheet {i + 1}</span>{s.back && <span className="flex items-center gap-1 text-muted"><RotateCw size={13} aria-hidden />{back ? "Back" : "Front"}</span>}</p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

/** One side, drawn by the renderer that prints it. */
function Face({ copies, plan, sheet, back, width, slots, name, hidden }: { copies: (DocSpec | undefined)[]; plan: SheetPlan; sheet: number; back: boolean; width: number; slots: Slot[]; name: (s: Slot) => string; hidden: boolean }) {
  const first = copies.find(Boolean);
  // Only this sheet's copies matter, so the rest of a long list can still be measured without redrawing it.
  const mine = copies.length === 1 ? copies : slots.map((s) => copies[s.copy]);
  const seen = useRef<{ mine: unknown[]; plan: SheetPlan; html: string } | null>(null);
  // eslint-disable-next-line react-hooks/refs -- a cache of the last drawing
  const same = seen.current && seen.current.plan === plan && seen.current.mine.length === mine.length && seen.current.mine.every((m, i) => m === mine[i]);
  // eslint-disable-next-line react-hooks/refs -- as above
  if (!same) seen.current = { mine, plan, html: first ? renderSheetsHtml(copies.length === 1 ? [first] : copies.map((c) => c ?? { ...first, pages: [] }), plan, "", { resolveImage: assetUrl }, { sheet, back }) : "" };
  const w = plan.w * 96, h = plan.h * 96;
  return (
    <span className={`paper turn-face ${back ? "turn-back" : ""}`} aria-hidden={hidden}>
      {/* eslint-disable-next-line react-hooks/refs -- as above */}
      <iframe title={`Sheet ${sheet + 1}, ${back ? "back" : "front"}`} aria-hidden srcDoc={seen.current!.html} tabIndex={-1} sandbox="allow-same-origin" className="pointer-events-none absolute left-0 top-0 origin-top-left border-0" style={{ width: w, height: h, transform: `scale(${width / w})` }} />
      {slots.map((s) => <span key={s.cell} className="absolute flex justify-center px-1" style={{ left: `${(s.x / plan.w) * 100}%`, width: `${(plan.page.w / plan.w) * 100}%`, bottom: `${((plan.h - s.y - plan.page.h) / plan.h) * 100}%` }}><span className="badge mb-1.5 block max-w-full truncate !bg-[#2a2236] !leading-[22px] !text-white">{name(s)}</span></span>)}
    </span>
  );
}
