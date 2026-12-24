import Link from "next/link";
import type { Project } from "@/lib/db/schema";
import type { DocSpec } from "@/lib/doc/types";
import type { SheetSpec } from "@/lib/sheet/types";
import { getCategory } from "@/lib/catalog";
import { withSamples } from "@/lib/doc/text";
import { checkWithoutLayout } from "@/lib/doc/preflight";
import { checkWorkbook } from "@/lib/sheet/check";
import { timeAgo } from "@/lib/time";
import { DocThumb, SheetThumb } from "./thumbs";
import { ProjectMenu } from "./project-menu";

export type Product = Pick<Project, "id" | "kind" | "status" | "title" | "categorySlug" | "spec" | "updatedAt">;

const problemsIn = (p: Product) => (p.status !== "ready" || !p.spec ? 0 : p.kind === "document" ? checkWithoutLayout(p.spec as DocSpec).length : checkWorkbook(p.spec as SheetSpec).length);

export function ProjectCard({ p }: { p: Product }) {
  const problems = problemsIn(p);
  return (
    <li className="relative">
      <Link href={`/app/projects/${p.id}`} className="group block">
        <span className="flex h-[232px] items-end max-sm:[zoom:.92]">
          {p.status === "ready" && p.spec ? (
            p.kind === "document" ? <DocThumb spec={withSamples(p.spec as DocSpec)} width={168} /> : <SheetThumb spec={p.spec as SheetSpec} width={176} />
          ) : (
            <span className="sheet dots grid h-[217px] w-[168px] place-items-center"><span className={`bg-white px-2 ${p.status === "failed" ? "text-alert" : ""}`}>{p.status === "failed" ? "Failed" : "In progress"}</span></span>
          )}
        </span>
        <span className="mt-4 block truncate pr-9 font-semibold group-hover:underline">{p.title}</span>
      </Link>
      <p className="text-[13px] text-muted">{getCategory(p.categorySlug)?.name ?? p.categorySlug}, {timeAgo(p.updatedAt)}</p>
      {problems > 0 && <p className="text-[13px] text-warn">{problems} to check</p>}
      <ProjectMenu id={p.id} title={p.title} ready={p.status === "ready"} />
    </li>
  );
}
