import Link from "next/link";
import { Choices } from "./choices";
import { ProjectCard, type Product } from "./project-card";
import { UndoDelete } from "./project-menu";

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
      <div className="mb-8 flex flex-wrap items-center gap-3">
        <h1 className="title mr-auto">Products</h1>
        {all > 0 && (<>
          <form className="flex"><input type="search" name="q" defaultValue={q} aria-label="Search products" placeholder="Search" className="input !w-44" />{kind && <input type="hidden" name="kind" value={kind} />}</form>
          <Choices label="Kind" value={kind} options={kindChoices((value) => link({ kind: value }))} />
        </>)}
        <Link href="/app/new" className="btn btn-primary">New product</Link>
      </div>
      {rows.length ? (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-[repeat(auto-fill,minmax(196px,1fr))] sm:gap-x-8">{rows.map((p) => <ProjectCard key={p.id} p={p} />)}</ul>
      ) : all ? (
        <p>Nothing matches. <Link className="link" href="/app">Show everything</Link></p>
      ) : (
        <div className="sheet dots grid max-w-xl place-items-center p-12"><div className="bg-white p-6 text-center"><p className="mb-4 font-display text-xl">No products yet</p><Link href="/app/templates" className="btn btn-outline">Start from a template</Link></div></div>
      )}
      {total > PER_PAGE && (
        <div className="mt-10 flex items-center gap-3 tabular-nums">
          {page > 1 && <Link className="btn btn-outline btn-sm" href={link({ page: page - 1 })}>Newer</Link>}
          {page} of {Math.ceil(total / PER_PAGE)}
          {page * PER_PAGE < total && <Link className="btn btn-outline btn-sm" href={link({ page: page + 1 })}>Older</Link>}
        </div>
      )}
      <UndoDelete />
    </>
  );
}
