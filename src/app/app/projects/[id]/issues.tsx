"use client";

interface Listed { id: string; severity: "error" | "warning"; title: string; detail: string; fix?: string }

/** Problems found, worst first. Shared by both editors. */
export function IssueList<I extends Listed>({ issues, onShow, onFix, onFixAll, busy, clear }: { issues: I[]; onShow: (i: I) => void; onFix: (i: I) => void; onFixAll: () => void; busy: boolean; clear: string }) {
  const fixable = issues.filter((i) => i.fix).length;
  if (!issues.length) return <p className="font-display text-xl" role="status">{clear}</p>;
  return (
    <div>
      <div className="flex items-center justify-between gap-3 pb-2">
        <h2 className="subtitle tabular-nums" role="status">{issues.length === 1 ? "1 problem" : `${issues.length} problems`}</h2>
        {fixable > 0 && <button type="button" className="btn btn-primary btn-sm" onClick={onFixAll} disabled={busy}>{busy ? "Fixing" : fixable === issues.length ? "Fix all" : `Fix ${fixable}`}</button>}
      </div>
      <ul>
        {issues.map((i) => (
          <li key={i.id} className="border-t border-line py-2.5">
            <button type="button" className="group block w-full text-left" onClick={() => onShow(i)}>
              <span className="flex items-baseline gap-2 font-semibold">
                <span className={`size-2.5 shrink-0 ${i.severity === "error" ? "bg-alert" : "rotate-45 bg-[#c77700]"}`}><span className="sr-only">{i.severity}</span></span>
                <span className="min-w-0 break-words group-hover:underline">{i.title}</span>
              </span>
              <span className="block break-words pl-[18px] text-[13px] text-muted">{i.detail}</span>
            </button>
            {i.fix && <button type="button" className="link ml-[18px] mt-0.5 text-[13px]" onClick={() => onFix(i)} disabled={busy}>{i.fix}</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
