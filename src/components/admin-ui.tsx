export function Figures({ items }: { items: { label: string; value: React.ReactNode; hint?: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-5 border-y-[1.5px] border-brand py-5 lg:grid-cols-4">
      {items.map((i) => <div key={i.label}><dt className="text-[13px] font-semibold text-muted">{i.label}</dt><dd className="text-2xl font-semibold tabular-nums">{i.value}</dd>{i.hint && <dd className="text-[13px] text-muted">{i.hint}</dd>}</div>)}
    </dl>
  );
}

export function PageTitle({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className="mb-6 flex flex-wrap items-center justify-between gap-4"><h1 className="title min-w-0 break-words">{title}</h1>{children}</div>;
}

export function Section({ title, link, children }: { title: string; link?: React.ReactNode; children: React.ReactNode }) {
  return <section className="mt-9 min-w-0"><div className="mb-1 flex items-baseline justify-between gap-4"><h2 className="subtitle">{title}</h2>{link}</div><div className="overflow-x-auto">{children}</div></section>;
}

/** Bars for the last thirty days. The table behind it is what a screen reader gets. */
export function BarSeries({ title, data, format = String }: { title: string; data: { label: string; value: number }[]; format?: (n: number) => string }) {
  const max = Math.max(0, ...data.map((d) => d.value));
  if (!max) return <p className="py-2 text-muted">Nothing in the last 30 days.</p>;
  return (
    <figure>
      <div className="flex h-36 items-end gap-[3px] border-b-[1.5px] border-brand" aria-hidden>
        {data.map((d) => <span key={d.label} title={`${d.label}: ${format(d.value)}`} className="flex h-full flex-1 items-end hover:bg-brand-50"><span className="block w-full bg-brand" style={{ height: `${max ? (d.value / max) * 100 : 0}%` }} /></span>)}
      </div>
      <figcaption className="mt-1 flex justify-between text-[13px] tabular-nums text-muted" aria-hidden><span>{data[0]?.label}</span><span>Most in a day: {format(max)}</span><span>{data.at(-1)?.label}</span></figcaption>
      <table className="sr-only"><caption>{title}</caption><tbody>{data.map((d) => <tr key={d.label}><th scope="row">{d.label}</th><td>{format(d.value)}</td></tr>)}</tbody></table>
    </figure>
  );
}

export const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: n > 0 && n < 1 ? 4 : 2 })}`;

const WORDS: Record<string, string> = { past_due: "Past due", succeeded: "Done", ready: "Ready", queued: "Queued", generating: "In progress" };
export function Status({ status }: { status: string }) {
  const bad = ["failed", "unpaid", "incomplete_expired"].includes(status), warn = ["past_due", "incomplete"].includes(status);
  return <span className={`tag ${bad ? "tag-alert" : warn ? "tag-warn" : ""}`}>{WORDS[status] ?? status[0].toUpperCase() + status.slice(1)}</span>;
}
