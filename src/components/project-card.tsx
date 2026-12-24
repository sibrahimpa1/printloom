import Link from "next/link";
import { CircleAlert, Loader } from "lucide-react";
import type { Project } from "@/lib/db/schema";
import type { DocSpec } from "@/lib/doc/types";
import type { SheetSpec } from "@/lib/sheet/types";
import { getCategory } from "@/lib/catalog";
import { withSamples } from "@/lib/doc/text";
import { healthOf } from "@/lib/health";
import { timeAgo } from "@/lib/time";
import { Laptop, Mockup, sceneFor } from "./mockup";
import { SheetThumb } from "./thumbs";
import { ProjectMenu } from "./project-menu";

export type Product = Pick<Project, "id" | "kind" | "status" | "title" | "categorySlug" | "spec" | "updatedAt">;

/** The product as an object on its own small stage. Shared with the template library. */
export function MockupTile({ kind, category, spec }: { kind: string; category: string; spec: unknown }) {
  return (
    <span className="stage grid h-[236px] place-items-center overflow-hidden rounded-t-[19px] max-sm:h-[184px]">
      <span className="max-sm:[zoom:.74]">{kind === "document" ? <Mockup spec={withSamples(spec as DocSpec)} scene={sceneFor(category)} width={132} /> : <Laptop><SheetThumb spec={spec as SheetSpec} width={174} /></Laptop>}</span>
    </span>
  );
}

export function ProjectCard({ p }: { p: Product }) {
  const problems = healthOf(p).issues.length, failed = p.status === "failed";
  return (
    <li className="product card relative !p-0">
      <Link href={`/app/projects/${p.id}`} className="group block rounded-[19px]">
        {p.status === "ready" && p.spec ? <MockupTile kind={p.kind} category={p.categorySlug} spec={p.spec} /> : (
          <span className="stage grid h-[236px] place-content-center justify-items-center gap-2 rounded-t-[19px] max-sm:h-[184px]">
            {failed ? <CircleAlert className="text-alert" aria-hidden /> : <Loader className="animate-spin text-brand" aria-hidden />}
            <span className={`badge ${failed ? "badge-alert" : "badge-brand"}`}>{failed ? "Failed" : "In progress"}</span>
          </span>
        )}
        <span className="block truncate px-4 pt-3.5 text-[15px] font-semibold group-hover:text-brand-600">{p.title}</span>
      </Link>
      <p className="truncate px-4 pr-12 text-[13px] text-muted">{getCategory(p.categorySlug)?.name ?? p.categorySlug}, {timeAgo(p.updatedAt)}</p>
      <p className="flex min-h-[46px] items-start px-4 pt-2">{problems > 0 && <span className="badge badge-warn">{problems} to check</span>}</p>
      <ProjectMenu id={p.id} title={p.title} ready={p.status === "ready"} />
    </li>
  );
}
