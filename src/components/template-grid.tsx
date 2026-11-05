import { Crown } from "lucide-react";
import type { Template } from "@/lib/db/schema";
import type { DocSpec } from "@/lib/doc/types";
import type { SheetSpec } from "@/lib/sheet/types";
import { DocThumb, SheetThumb } from "./thumbs";
import { getCategory } from "@/lib/catalog";

export function TemplateGrid({ templates, action, locked }: { templates: Template[]; action: (t: Template) => React.ReactNode; locked?: (t: Template) => boolean }) {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {templates.map((t) => (
        <div key={t.id} className="card flex flex-col overflow-hidden">
          <div className="relative flex h-64 items-center justify-center bg-[#f3f0ea]">
            {t.kind === "document" ? <DocThumb spec={t.spec as DocSpec} width={165} /> : <SheetThumb spec={t.spec as SheetSpec} width={200} />}
            {t.premium && <span className="chip absolute right-3 top-3 bg-ink text-white"><Crown size={11} className="text-coral" /> Premium</span>}
          </div>
          <div className="flex flex-1 flex-col gap-1 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">{getCategory(t.categorySlug)?.name ?? t.categorySlug}</p>
            <p className="font-semibold">{t.title}</p>
            <p className="flex-1 text-sm text-muted">{t.description}</p>
            <div className="mt-3">{action(t)}</div>
            {locked?.(t) && <p className="mt-1 text-[11px] text-muted">Requires Creator or Pro.</p>}
          </div>
        </div>
      ))}
    </div>
  );
}
