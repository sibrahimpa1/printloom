import { listTemplates } from "@/lib/templates";
import { getCategory } from "@/lib/catalog";
import { PageTitle } from "@/components/admin-ui";
import { updateTemplateAction, templateFromProjectAction } from "../actions";

export const metadata = { title: "Templates · Admin" };

function Toggle({ id, field, value, label }: { id: string; field: string; value: boolean; label: string }) {
  return (
    <form action={updateTemplateAction}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="field" value={field} /><input type="hidden" name="value" value={String(!value)} />
      <button className={`chip ${value ? "bg-mint-50 text-mint" : "bg-[#f1ede6] text-muted"}`} title={`Toggle ${label}`}>{label}: {value ? "on" : "off"}</button>
    </form>
  );
}

export default async function AdminTemplates({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const templates = await listTemplates({ includeUnpublished: true });
  const { error } = await searchParams;
  return (
    <>
      <PageTitle title="Templates" sub={`${templates.length} templates in the library.`} />
      <div className="card mb-6 p-5">
        <p className="mb-3 font-semibold">Publish a project as a template</p>
        <form action={templateFromProjectAction} className="grid gap-2 md:grid-cols-[1.2fr_1fr_1.5fr_auto_auto]">
          <input name="projectId" className="input" placeholder="Project ID (from the editor URL)" required />
          <input name="title" className="input" placeholder="Title (optional)" />
          <input name="description" className="input" placeholder="Short description" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="premium" /> Premium</label>
          <button className="btn btn-dark">Create</button>
        </form>
        {error && <p className="mt-2 text-sm text-[#b4462b]">Project not found.</p>}
      </div>
      <div className="card overflow-x-auto">
        <table className="table-clean">
          <thead><tr><th>Template</th><th>Category</th><th>Type</th><th className="text-right">Uses</th><th>Settings</th><th /></tr></thead>
          <tbody>
            {templates.map((t) => (
              <tr key={t.id}>
                <td><p className="font-semibold">{t.title}</p><p className="text-xs text-muted">{t.slug}</p></td>
                <td>{getCategory(t.categorySlug)?.name ?? t.categorySlug}</td>
                <td>{t.kind}</td>
                <td className="text-right">{t.uses}</td>
                <td><div className="flex flex-wrap gap-1"><Toggle id={t.id} field="published" value={t.published} label="Published" /><Toggle id={t.id} field="premium" value={t.premium} label="Premium" /><Toggle id={t.id} field="featured" value={t.featured} label="Featured" /></div></td>
                <td><form action={updateTemplateAction}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="field" value="delete" /><button className="text-xs font-semibold text-[#b4462b]">Delete</button></form></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
