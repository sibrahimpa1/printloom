import Link from "next/link";
import { ArrowRight, Check, FileStack, LayoutTemplate, ListChecks, Plus, Search } from "lucide-react";
import { getCategory } from "@/lib/catalog";
import { withSamples } from "@/lib/doc/text";
import type { DocSpec } from "@/lib/doc/types";
import { healthOf } from "@/lib/health";
import type { SheetSpec } from "@/lib/sheet/types";
import { timeAgo } from "@/lib/time";
import { Chip, Empty, Kpi, PageHead, Panel } from "./card";
import { Choices } from "./choices";
import { Laptop } from "./mockup";
import { ProjectCard, type Product } from "./project-card";
import { UndoDelete } from "./project-menu";
import { Stage } from "./stage";
import { GRID } from "./template-grid";
import { SheetThumb } from "./thumbs";

export const PER_PAGE = 24;
export interface ListQuery { q: string; kind: "" | "document" | "spreadsheet"; page: number }

export const kindOf = (k: string | null | undefined): ListQuery["kind"] => (k === "document" || k === "spreadsheet" ? k : "");
export const readQuery = ({ q = "", kind, page }: { q?: string; kind?: string; page?: string }): ListQuery => ({ q, kind: kindOf(kind), page: Math.max(1, Math.trunc(Number(page)) || 1) });
export const kindChoices = (href: (kind: string) => string) => [["", "All"], ["document", "Documents"], ["spreadsheet", "Spreadsheets"]].map(([value, label]) => ({ value, label, href: href(value) }));

/** `rows` is one page of the products that match, `total` how many match and `all` how many there are. */
export function ProductList({ query: { q, kind, page }, rows, total, all }: { query: ListQuery; rows: Product[]; total: number; all: number }) {
  const link = (over: { kind?: string; page?: number }) => {
    const s = new URLSearchParams();
    if (q) s.set("q", q);
    if (over.kind ?? kind) s.set("kind", over.kind ?? kind);
    if (over.page && over.page > 1) s.set("page", String(over.page));
    return `/app${s.size ? `?${s}` : ""}`;
  };
  return (
    <>
      <PageHead title="Products"><Link href="/app/new" className="btn btn-primary"><Plus size={17} aria-hidden />New product</Link></PageHead>
      {!q && !kind && page === 1 && rows.length > 0 && <Overview latest={rows.slice(0, 12)} all={all} />}
      {all > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Chip icon={FileStack}>{q ? `Matching “${q.slice(0, 40)}”` : "All products"}</Chip>
          <form className="relative ml-auto max-sm:order-last max-sm:w-full"><Search size={17} className="pointer-events-none absolute left-3.5 top-[11px] text-muted" aria-hidden /><input type="search" name="q" defaultValue={q} aria-label="Search products" placeholder="Search" className="input !pl-10 sm:!w-60" />{kind && <input type="hidden" name="kind" value={kind} />}</form>
          <Choices label="Kind" value={kind} options={kindChoices((value) => link({ kind: value }))} />
        </div>
      )}
      {rows.length ? (
        <ul className={GRID}>{rows.map((p) => <ProjectCard key={p.id} p={p} />)}</ul>
      ) : all ? (
        <div className="card grid justify-items-center gap-3 !py-14 text-center"><span className="coin"><Search size={18} aria-hidden /></span><p className="subtitle">Nothing matches</p><Link className="btn btn-outline" href="/app">Show everything</Link></div>
      ) : (
        <div className="card stage grid justify-items-center gap-4 !py-20 text-center"><span className="coin coin-solid"><LayoutTemplate size={18} aria-hidden /></span><p className="text-[20px] font-semibold">No products yet</p><Link href="/app/templates" className="btn btn-outline">Start from a template</Link></div>
      )}
      {total > PER_PAGE && (
        <div className="mt-6 flex items-center justify-center gap-3 tabular-nums">
          {page > 1 && <Link className="btn btn-outline btn-sm" href={link({ page: page - 1 })}>Newer</Link>}
          {page} of {Math.ceil(total / PER_PAGE)}
          {page * PER_PAGE < total && <Link className="btn btn-outline btn-sm" href={link({ page: page + 1 })}>Older</Link>}
        </div>
      )}
      <UndoDelete />
    </>
  );
}

/** How the latest products are doing, and which of them need work. */
function Overview({ latest, all }: { latest: Product[]; all: number }) {
  const known = latest.map((p) => ({ p, health: healthOf(p) }));
  const ready = known.filter(({ p }) => p.status === "ready" && p.spec);
  const todo = known.filter(({ p, health }) => health.issues.length || p.status === "failed");
  const pages = ready.reduce((n, { health }) => n + health.pages, 0), flagged = ready.reduce((n, { health }) => n + health.flagged, 0);
  const issues = ready.reduce((n, { health }) => n + health.issues.length, 0);
  const most = Math.max(1, ...ready.map(({ health }) => health.pages));
  const size = (p: Product, n: number) => `${n} ${p.kind === "document" ? "page" : "sheet"}${n === 1 ? "" : "s"}`;
  return (
    <div className="mb-7 grid gap-5 lg:grid-cols-[minmax(0,1fr)_372px]">
      {ready.length > 0 && (
        <Stage items={ready.slice(0, 5).map(({ p, health }) => ({
          id: p.id, title: p.title, category: p.categorySlug, problems: health.issues.length,
          meta: `${getCategory(p.categorySlug)?.name ?? p.categorySlug}, ${size(p, health.pages)}, ${timeAgo(p.updatedAt)}`,
          ...(p.kind === "document" ? { doc: withSamples(p.spec as DocSpec) } : { sheet: { large: <Laptop><span className="block [zoom:1.8]"><SheetThumb spec={p.spec as SheetSpec} width={190} /></span></Laptop>, small: <span className="[zoom:.21]"><SheetThumb spec={p.spec as SheetSpec} width={176} /></span> } }),
        }))} />
      )}
      <div className="flex min-w-0 flex-col gap-5">
        <dl className="grid grid-cols-2 gap-5">
          <Kpi label="Products" value={all} />
          <Kpi label="To check" value={issues} dot={issues ? "#d97706" : "#059669"} badge={issues ? `in ${ready.filter(({ health }) => health.issues.length).length}` : "All clear"} tone={issues ? "warn" : "ok"} />
        </dl>
        {ready.length > 0 && (
          <section className="card flex-1" aria-label="Pages">
            <div className="flex items-end justify-between gap-3"><div><h2 className="text-[13px] text-muted">Pages and sheets</h2><p className="figure">{pages}</p></div><span className={`badge mb-1 ${flagged ? "badge-warn" : "badge-ok"}`}>{flagged ? `${flagged} to check` : "All clear"}</span></div>
            <ul className="mt-4 space-y-3">
              {ready.slice(0, 5).map(({ p, health }) => (
                <li key={p.id} className="relative text-[13px]">
                  <div className="flex justify-between gap-3"><span className="truncate">{p.title}</span><span className="tabular-nums text-muted">{health.pages}</span></div>
                  <div aria-hidden className="mt-1 flex h-2.5 gap-0.5" style={{ width: `${(health.pages / most) * 100}%` }}>
                    {health.pages > health.flagged && <span className="rounded-full bg-gradient-to-r from-brand to-pink" style={{ flex: health.pages - health.flagged }} />}
                    {health.flagged > 0 && <span className="rounded-full bg-[#f0a92b]" style={{ flex: health.flagged }} />}
                  </div>
                  <span className="tip" aria-hidden>{size(p, health.pages)}{health.flagged ? `, ${health.flagged} to check` : ", all clear"}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <Panel icon={ListChecks} title="Needs you" className="lg:col-span-2" end={todo.length > 0 && <span className="text-[13px] text-muted">{todo.length} {todo.length === 1 ? "product" : "products"}</span>}>
        {todo.length ? (
          <ul className="rows">
            {todo.slice(0, 4).map(({ p, health }) => (
              <li key={p.id}>
                <span className={`coin ${health.issues.length ? "coin-warn" : "coin-alert"}`}><ListChecks size={18} aria-hidden /></span>
                <div className="min-w-0 flex-1"><p className="truncate font-semibold">{p.title}</p><p className="truncate text-[13px] text-muted">{health.issues[0] ?? "It couldn't be made"}{health.issues.length > 1 && ` and ${health.issues.length - 1} more`}</p></div>
                <Link href={`/app/projects/${p.id}?mode=check`} className="btn btn-outline btn-sm" aria-label={`Check ${p.title}`}>{health.issues.length ? "Check" : "Open"}<ArrowRight size={15} aria-hidden /></Link>
              </li>
            ))}
          </ul>
        ) : <Empty><span className="inline-flex items-center gap-2"><Check size={17} className="text-ok" aria-hidden />Nothing to check</span></Empty>}
      </Panel>
    </div>
  );
}
