import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { AlertTriangle } from "lucide-react";
import { db, schema } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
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

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const project = await getOwnedProject(user, (await params).id);
  if (!project) notFound();

  if (project.status === "queued" || project.status === "generating") {
    return <Generating projectId={project.id} title={project.title} kind={project.kind === "spreadsheet" ? "spreadsheet" : "document"} />;
  }
  if (project.status === "failed" || !project.spec) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center gap-4 px-5 text-center">
        <AlertTriangle className="text-coral" size={36} />
        <h1 className="display text-2xl font-semibold">We couldn&apos;t generate “{project.title}”</h1>
        <p className="text-sm text-muted">{project.error ?? "Unknown error"}</p>
        <p className="text-xs text-muted">No credits were used.</p>
        <div className="flex gap-2">
          <form action={retryAction}><input type="hidden" name="id" value={project.id} /><button className="btn btn-primary">Try again</button></form>
          <Link className="btn btn-outline" href="/app/new">Change the brief</Link>
        </div>
      </div>
    );
  }

  await db.update(schema.projects).set({ lastOpenedAt: new Date() }).where(eq(schema.projects.id, project.id));
  const acc = await getAccount(user);
  const caps = {
    canExport: can(acc.entitlement, "export"),
    canGoogle: can(acc.entitlement, "googleSheets"),
    googleConfigured: features.googleLive,
    googleConnected: !!(await googleAccount(user.id)),
  };
  // The editor takes over the whole viewport.
  return (
    <div className="fixed inset-0 z-40">
      {project.kind === "document" ? (
        <DocEditor projectId={project.id} initial={project.spec as DocSpec} version={project.version} editorState={project.editorState as never} caps={caps} />
      ) : (
        <SheetEditor projectId={project.id} initial={project.spec as SheetSpec} version={project.version} editorState={project.editorState as never} caps={caps} />
      )}
    </div>
  );
}
