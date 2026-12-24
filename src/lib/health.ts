import type { Project } from "./db/schema";
import { checkWithoutLayout } from "./doc/preflight";
import type { DocSpec } from "./doc/types";
import { checkWorkbook } from "./sheet/check";
import type { SheetSpec } from "./sheet/types";

export interface Health { issues: string[]; pages: number; /** Pages or sheets with something to fix. */ flagged: number }

/** What can be told about a product without laying it out. The editor's check also measures every page. */
export function healthOf(p: Pick<Project, "kind" | "status" | "spec">): Health {
  if (p.status !== "ready" || !p.spec) return { issues: [], pages: 0, flagged: 0 };
  if (p.kind === "document") {
    const spec = p.spec as DocSpec, found = checkWithoutLayout(spec);
    return { issues: found.map((i) => i.title), pages: spec.pages.length, flagged: new Set(found.flatMap((i) => i.pageId ?? [])).size };
  }
  const spec = p.spec as SheetSpec, found = checkWorkbook(spec);
  return { issues: found.map((i) => i.title), pages: spec.sheets.length, flagged: new Set(found.map((i) => i.sheet)).size };
}
