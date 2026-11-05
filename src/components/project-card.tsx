import Link from "next/link";
import { Loader2, AlertTriangle } from "lucide-react";
import type { Project } from "@/lib/db/schema";
import type { DocSpec } from "@/lib/doc/types";
import type { SheetSpec } from "@/lib/sheet/types";
import { DocThumb, SheetThumb } from "./thumbs";
import { getCategory } from "@/lib/catalog";

export function timeAgo(d: Date): string {
  const s = Math.round((Date.now() - d.getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

export function ProjectCard({ p }: { p: Project }) {
  return (
    <Link href={`/app/projects/${p.id}`} className="group card flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="flex h-56 items-center justify-center overflow-hidden bg-[#f3f0ea]">
        {p.status === "ready" && p.spec ? (
          p.kind === "document" ? <DocThumb spec={p.spec as DocSpec} width={150} /> : <SheetThumb spec={p.spec as SheetSpec} width={180} />
        ) : p.status === "failed" ? (
          <span className="flex flex-col items-center gap-2 text-sm text-[#b4462b]"><AlertTriangle /> Generation failed</span>
        ) : (
          <span className="flex flex-col items-center gap-2 text-sm text-muted"><Loader2 className="animate-spin" /> Generating…</span>
        )}
      </div>
      <div className="p-4">
        <p className="truncate font-semibold group-hover:text-brand">{p.title}</p>
        <p className="text-xs text-muted">{getCategory(p.categorySlug)?.name ?? p.categorySlug} · edited {timeAgo(p.updatedAt)}</p>
      </div>
    </Link>
  );
}
