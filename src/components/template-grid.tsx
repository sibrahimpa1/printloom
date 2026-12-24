import type { Template } from "@/lib/db/schema";
import type { DocSpec } from "@/lib/doc/types";
import type { SheetSpec } from "@/lib/sheet/types";
import { withSamples } from "@/lib/doc/text";
import { getCategory } from "@/lib/catalog";
import { DocThumb, SheetThumb } from "./thumbs";

export type Listed = Pick<Template, "id" | "kind" | "title" | "categorySlug" | "spec" | "premium">;

export function TemplateGrid({ templates, action }: { templates: Listed[]; action: (t: Listed) => React.ReactNode }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-[repeat(auto-fill,minmax(196px,1fr))] sm:gap-x-8">
      {templates.map((t) => (
        <li key={t.id}>
          <div className="flex h-[232px] items-end max-sm:[zoom:.92]">{t.kind === "document" ? <DocThumb spec={withSamples(t.spec as DocSpec)} width={168} /> : <SheetThumb spec={t.spec as SheetSpec} width={176} />}</div>
          <h2 className="mt-4 truncate font-semibold">{t.title}</h2>
          <p className="mb-2 text-[13px] text-muted">{getCategory(t.categorySlug)?.name ?? t.categorySlug}{t.premium && ", premium"}</p>
          {action(t)}
        </li>
      ))}
    </ul>
  );
}
