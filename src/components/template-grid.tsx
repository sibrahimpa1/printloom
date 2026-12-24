import type { Template } from "@/lib/db/schema";
import { getCategory } from "@/lib/catalog";
import { MockupTile } from "./project-card";

export type Listed = Pick<Template, "id" | "kind" | "title" | "categorySlug" | "spec" | "premium">;
export const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(232px,1fr))] sm:gap-5";

export function TemplateGrid({ templates, action }: { templates: Listed[]; action: (t: Listed) => React.ReactNode }) {
  return (
    <ul className={GRID}>
      {templates.map((t) => (
        <li key={t.id} className="card relative flex flex-col !p-0">
          <MockupTile kind={t.kind} category={t.categorySlug} spec={t.spec} />
          {t.premium && <span className="badge badge-brand absolute right-3 top-3 !bg-white">Premium</span>}
          <div className="flex flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-2.5 p-4">
            <div className="min-w-0 flex-1 basis-32"><h2 className="truncate text-[15px] font-semibold" title={t.title}>{t.title}</h2><p className="truncate text-[13px] text-muted">{getCategory(t.categorySlug)?.name ?? t.categorySlug}</p></div>
            {action(t)}
          </div>
        </li>
      ))}
    </ul>
  );
}
