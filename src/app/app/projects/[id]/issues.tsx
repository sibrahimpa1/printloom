"use client";

import { Check, CircleAlert, TriangleAlert, WandSparkles } from "lucide-react";

interface Listed { id: string; severity: "error" | "warning"; title: string; detail: string; fix?: string }

/** Problems found, worst first. Shared by both editors. */
export function IssueList<I extends Listed>({ issues, onShow, onFix, onFixAll, busy, clear }: { issues: I[]; onShow: (i: I) => void; onFix: (i: I) => void; onFixAll: () => void; busy: boolean; clear: string }) {
  const fixable = issues.filter((i) => i.fix).length;
  if (!issues.length) return <div className="well grid justify-items-center gap-3 !py-9 text-center"><span className="coin coin-ok"><Check size={19} aria-hidden /></span><p className="subtitle" role="status">{clear}</p></div>;
  return (
    <div>
      <div className="flex min-h-10 items-center justify-between gap-3">
        <h2 className="subtitle tabular-nums" role="status">{issues.length === 1 ? "1 problem" : `${issues.length} problems`}</h2>
        {fixable > 0 && <button type="button" className="btn btn-primary btn-sm" onClick={onFixAll} disabled={busy}><WandSparkles size={15} aria-hidden />{busy ? "Fixing" : fixable === issues.length ? "Fix all" : `Fix ${fixable}`}</button>}
      </div>
      <ul className="mt-3 space-y-2.5">
        {issues.map((i) => {
          const error = i.severity === "error", Icon = error ? CircleAlert : TriangleAlert;
          return (
            <li key={i.id} className="well !p-3 transition-colors hover:border-[#cdb6f7]">
              <button type="button" className="group flex w-full gap-3 rounded-lg text-left" onClick={() => onShow(i)}>
                <span className={`coin !size-8 !rounded-[10px] ${error ? "coin-alert" : "coin-warn"}`}><Icon size={16} aria-hidden /><span className="sr-only">{i.severity}</span></span>
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-semibold leading-5 group-hover:text-brand-600">{i.title}</span>
                  <span className="block break-words text-[13px] text-muted">{i.detail}</span>
                </span>
              </button>
              {i.fix && <button type="button" className="btn btn-outline btn-sm ml-11 mt-2 !h-auto max-w-[calc(100%-44px)] !whitespace-normal text-left" onClick={() => onFix(i)} disabled={busy}>{i.fix}</button>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
