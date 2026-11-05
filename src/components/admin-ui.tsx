export function Kpi({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="card p-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted">{label}</p>
      <p className="display mt-1 text-3xl font-semibold">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function PageTitle({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="display text-3xl font-semibold">{title}</h1>
        {sub && <p className="text-muted">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

/** Simple bar chart for admin trends (no chart library needed). */
export function BarSeries({ data, format = (n) => String(n), color = "#5b4bdb" }: { data: { label: string; value: number }[]; format?: (n: number) => string; color?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="flex h-40 items-end gap-1" role="img" aria-label="Bar chart">
      {data.map((d) => (
        <div key={d.label} className="group relative flex h-full flex-1 flex-col items-center justify-end">
          <div className="w-full rounded-t" style={{ height: `${(d.value / max) * 100}%`, minHeight: d.value ? 3 : 1, background: d.value ? color : "#e7e3dc" }} />
          <span className="pointer-events-none absolute -top-6 z-10 hidden whitespace-nowrap rounded bg-ink px-1.5 py-0.5 text-[10px] text-white group-hover:block">{d.label}: {format(d.value)}</span>
        </div>
      ))}
    </div>
  );
}

export const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: n > 0 && n < 1 ? 4 : 2 })}`;

export function StatusChip({ status }: { status: string }) {
  const cls = ["active", "trialing", "succeeded", "ready"].includes(status) ? "bg-mint-50 text-mint" : ["past_due", "pending", "queued", "generating"].includes(status) ? "bg-[#fff6e0] text-amber" : "bg-coral-50 text-[#b4462b]";
  return <span className={`chip ${cls}`}>{status}</span>;
}
