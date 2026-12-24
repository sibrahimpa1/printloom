import { and, desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/session";
import { listTemplates } from "@/lib/templates";
import { getCategory } from "@/lib/catalog";
import { PageTitle } from "@/components/admin-ui";
import { updateTemplateAction, templateFromProjectAction } from "../actions";

export const metadata = { title: "Templates" };

function Switch({ id, field, on, label }: { id: string; field: string; on: boolean; label: string }) {
  return (
    <form action={updateTemplateAction}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="field" value={field} /><input type="hidden" name="value" value={String(!on)} />
      <button role="switch" aria-checked={on} aria-label={label} className="block h-5 w-9 rounded-full border-[1.5px] border-brand p-0.5 aria-checked:bg-brand"><span className={`block size-3 rounded-full ${on ? "ml-auto bg-white" : "bg-brand"}`} /></button>
    </form>
  );
}

export default async function AdminTemplates({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const admin = await requireAdmin();
  const p = schema.projects;
  const [templates, mine, { error }] = await Promise.all([
    listTemplates({ includeUnpublished: true }),
    db.select({ id: p.id, title: p.title }).from(p).where(and(eq(p.userId, admin.id), eq(p.status, "ready"), isNull(p.deletedAt))).orderBy(desc(p.updatedAt)).limit(50),
    searchParams,
  ]);
  return (
    <>
      <PageTitle title="Templates" />
      {mine.length > 0 && (
        <form action={templateFromProjectAction} className="mb-8 flex flex-wrap items-end gap-3">
          <div><label className="label" htmlFor="projectId">Publish one of your products</label><select id="projectId" name="projectId" className="input !w-64">{mine.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></div>
          <label className="flex min-h-9 items-center gap-2"><input type="checkbox" name="premium" className="size-4 accent-brand" />Premium</label>
          <button className="btn btn-outline">Publish</button>
        </form>
      )}
      {error && <p className="note note-alert mb-4" role="alert">That product no longer exists.</p>}
      <div className="overflow-x-auto">
        <table className="table-clean">
          <thead><tr><th>Template</th><th>Category</th><th className="text-right">Uses</th><th>Published</th><th>Premium</th><th>Featured</th></tr></thead>
          <tbody>
            {templates.map((t) => (
              <tr key={t.id}>
                <td className="font-semibold">{t.title}</td>
                <td>{getCategory(t.categorySlug)?.name ?? t.categorySlug}</td>
                <td className="text-right">{t.uses}</td>
                {(["published", "premium", "featured"] as const).map((f) => <td key={f}><Switch id={t.id} field={f} on={t[f]} label={`${t.title}: ${f}`} /></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
