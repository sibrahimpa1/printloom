import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { CircleAlert } from "lucide-react";
import { db, schema } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { imageSizes } from "@/lib/storage";
import { getOwnedProject } from "@/lib/projects";
import { getAccount } from "@/lib/billing/entitlements";
import { can } from "@/lib/billing/plans";
import { features } from "@/lib/env";
import { googleAccount } from "@/lib/google/drive";
import type { DocSpec } from "@/lib/doc/types";
import type { SheetSpec } from "@/lib/sheet/types";
import { Generating } from "./generating";
import { DocEditor } from "./doc-editor";
import { SheetEditor } from "./sheet-editor";
import { retryAction } from "./actions";

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ mode?: string }> }) {
  const user = await requireUser();
  const project = await getOwnedProject(user, (await params).id);
  if (!project) notFound();

  if (project.status === "queued" || project.status === "generating") {
    return <Generating projectId={project.id} title={project.title} />;
  }
  if (project.status === "failed" || !project.spec) {
    return (
      <div className="card mx-auto mt-6 grid max-w-xl justify-items-center gap-4 !py-14 text-center md:mt-14">
        <span className="coin coin-alert !size-14 !rounded-2xl"><CircleAlert size={24} aria-hidden /></span>
        <h1 className="title">{project.title}</h1>
        <p>{project.error ?? "This product couldn't be made."} No credits were used.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <form action={retryAction}><input type="hidden" name="id" value={project.id} /><button className="btn btn-primary">Try again</button></form>
          <Link className="btn btn-outline" href="/app/new">Change the brief</Link>
        </div>
      </div>
    );
  }

  await db.update(schema.projects).set({ lastOpenedAt: new Date() }).where(eq(schema.projects.id, project.id));
  const acc = await getAccount(user);
  const caps = {
    demo: !features.aiLive || features.demoBilling,
    maxCopies: acc.entitlement.plan.maxCopies,
    canExport: can(acc.entitlement, "export"),
    canGoogle: can(acc.entitlement, "googleSheets"),
    googleConfigured: features.googleLive,
    googleConnected: !!(await googleAccount(user.id)),
  };
  const { mode } = await searchParams;
  const editorState = { ...(project.editorState as object | null), ...(mode && { mode }) } as never;
  // The editor takes over the whole viewport.
  return (
    <div className="fixed inset-0 z-40 bg-canvas">
      {project.kind === "document" ? (
        <DocEditor projectId={project.id} initial={project.spec as DocSpec} version={project.version} editorState={editorState} caps={caps} images={await imageSizes(project.spec as DocSpec, user.id)} />
      ) : (
        <SheetEditor projectId={project.id} initial={project.spec as SheetSpec} version={project.version} editorState={editorState} caps={caps} />
      )}
    </div>
  );
}
