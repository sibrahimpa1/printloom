import { Empty, Kpi } from "./card";

export function Figures({ items }: { items: { label: string; value: React.ReactNode; hint?: string }[] }) {
  return <dl className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">{items.map((i, n) => <Kpi key={i.label} label={i.label} value={i.value} badge={i.hint} dot={n % 2 ? "var(--color-pink)" : undefined} />)}</dl>;
}

/** Bars for the last thirty days. The table behind it is what a screen reader gets. */
export function BarSeries({ title, data, format = String }: { title: string; data: { label: string; value: number }[]; format?: (n: number) => string }) {
  const max = Math.max(0, ...data.map((d) => d.value));
  if (!max) return <Empty>Nothing in the last 30 days.</Empty>;
  return (
    <figure className="px-6 pb-5 pt-9">
      <div className="flex h-44 items-end gap-1 border-b border-line-2" aria-hidden>
        {data.map((d) => (
          <span key={d.label} className="group relative flex h-full flex-1 items-end rounded-t-md hover:bg-brand-50">
            <span className="block w-full rounded-t-md bg-gradient-to-t from-brand to-pink opacity-85 transition-opacity group-hover:opacity-100" style={{ height: `${(d.value / max) * 100}%` }} />
            <span className="tip">{d.label}: {format(d.value)}</span>
          </span>
        ))}
      </div>
      <figcaption className="mt-2 flex justify-between gap-3 text-[12px] tabular-nums text-muted" aria-hidden><span>{data[0]?.label}</span><span>Most in a day: {format(max)}</span><span>{data.at(-1)?.label}</span></figcaption>
      <table className="sr-only"><caption>{title}</caption><tbody>{data.map((d) => <tr key={d.label}><th scope="row">{d.label}</th><td>{format(d.value)}</td></tr>)}</tbody></table>
    </figure>
  );
}

export const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: n > 0 && n < 1 ? 4 : 2 })}`;

const WORDS: Record<string, string> = { past_due: "Past due", succeeded: "Done", ready: "Ready", queued: "Queued", generating: "In progress" };
export function Status({ status }: { status: string }) {
  const bad = ["failed", "unpaid", "incomplete_expired"].includes(status), warn = ["past_due", "incomplete"].includes(status);
  return <span className={`badge ${bad ? "badge-alert" : warn ? "badge-warn" : ["active", "ready", "succeeded"].includes(status) ? "badge-ok" : ""}`}>{WORDS[status] ?? status[0].toUpperCase() + status.slice(1)}</span>;
}
