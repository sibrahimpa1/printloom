import type { LucideIcon } from "lucide-react";

export function Chip({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return <h2 className="chip"><span><Icon size={13} aria-hidden /></span>{children}</h2>;
}

/** A card with a header chip, for lists and tables. */
export function Panel({ icon, title, end, children, className = "" }: { icon: LucideIcon; title: string; end?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card !p-0 ${className}`}>
      <div className="card-head"><Chip icon={icon}>{title}</Chip>{end && <div className="ml-auto flex flex-wrap items-center gap-3">{end}</div>}</div>
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}

export const Empty = ({ children }: { children: React.ReactNode }) => <p className="px-6 py-8 text-center text-muted">{children}</p>;

export function PageHead({ title, line, children }: { title: string; line?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <div className="mr-auto min-w-0"><h1 className="title break-words">{title}</h1>{line && <p className="mt-0.5 text-muted">{line}</p>}</div>
      {children}
    </div>
  );
}

export function Kpi({ label, value, badge, tone = "", dot = "var(--color-brand)" }: { label: string; value: React.ReactNode; badge?: React.ReactNode; tone?: "" | "ok" | "warn" | "alert" | "brand"; dot?: string }) {
  return (
    <div className="card !px-5 !py-4">
      <dt className="flex items-center gap-2 text-[13px] text-muted"><span className="size-2 shrink-0 rounded-full" style={{ background: dot }} />{label}</dt>
      <dd className="mt-1 flex flex-wrap items-end justify-between gap-x-3 gap-y-1"><span className="figure">{value}</span>{badge && <span className={`badge mb-1 ${tone && `badge-${tone}`}`}>{badge}</span>}</dd>
    </div>
  );
}
