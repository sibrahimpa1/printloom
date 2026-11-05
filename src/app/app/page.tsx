import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { ArrowRight, Plus, Sparkles } from "lucide-react";
import { db, schema } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { getAccount } from "@/lib/billing/entitlements";
import { ProjectCard, timeAgo } from "@/components/project-card";
import { DocThumb, SheetThumb } from "@/components/thumbs";
import { getCategory } from "@/lib/catalog";
import type { DocSpec } from "@/lib/doc/types";
import type { SheetSpec } from "@/lib/sheet/types";

export const metadata = { title: "Dashboard" };

export default async function Dashboard() {
  const user = await requireUser();
  const acc = await getAccount(user);
  const projects = await db.select().from(schema.projects).where(eq(schema.projects.userId, user.id)).orderBy(desc(schema.projects.updatedAt)).limit(24);
  // "Continue where you left off": the project opened most recently in the editor.
  const last = [...projects].filter((p) => p.lastOpenedAt && p.status === "ready").sort((a, b) => b.lastOpenedAt!.getTime() - a.lastOpenedAt!.getTime())[0];
  return (
    <div className="mx-auto max-w-6xl px-5 py-8 md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-3xl font-semibold">Hi{user.name ? `, ${user.name.split(" ")[0]}` : ""} 👋</h1>
          <p className="text-muted">You have <b className="text-ink">{acc.creditsLeft}</b> AI credit{acc.creditsLeft === 1 ? "" : "s"} left this month.</p>
        </div>
        <Link href="/app/new" className="btn btn-primary"><Plus size={16} /> New product</Link>
      </div>

      {last && (
        <Link href={`/app/projects/${last.id}`} className="card mt-8 flex flex-col gap-6 overflow-hidden bg-gradient-to-r from-white to-brand-50 p-6 transition hover:shadow-lg sm:flex-row sm:items-center">
          <div className="shrink-0">{last.kind === "document" ? <DocThumb spec={last.spec as DocSpec} width={110} /> : <SheetThumb spec={last.spec as SheetSpec} width={150} />}</div>
          <div className="flex-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-brand">Continue where you left off</p>
            <p className="display mt-1 text-2xl font-semibold">{last.title}</p>
            <p className="text-sm text-muted">{getCategory(last.categorySlug)?.name} · last opened {timeAgo(last.lastOpenedAt!)} · all changes saved</p>
          </div>
          <span className="btn btn-dark">Resume editing <ArrowRight size={16} /></span>
        </Link>
      )}

      <h2 className="mb-4 mt-10 text-lg font-semibold">Your products</h2>
      {projects.length ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {projects.map((p) => <ProjectCard key={p.id} p={p} />)}
        </div>
      ) : (
        <div className="card flex flex-col items-center gap-3 p-12 text-center">
          <Sparkles className="text-brand" />
          <p className="text-lg font-semibold">Create your first product</p>
          <p className="max-w-md text-sm text-muted">Generate a planner, e-book or spreadsheet with AI, or start from a ready-made template.</p>
          <div className="mt-2 flex gap-2"><Link href="/app/new" className="btn btn-primary">Generate with AI</Link><Link href="/app/templates" className="btn btn-outline">Browse templates</Link></div>
        </div>
      )}
    </div>
  );
}
