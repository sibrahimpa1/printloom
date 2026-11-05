import { asc } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { PageTitle } from "@/components/admin-ui";
import { CategoryIcon } from "@/components/category-icon";
import { updateCategoryAction } from "../actions";

export const metadata = { title: "Categories · Admin" };

export default async function AdminCategories() {
  const cats = await db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder));
  return (
    <>
      <PageTitle title="Categories" sub={`${cats.filter((c) => c.enabled).length} of ${cats.length} enabled in the generator.`} />
      <div className="card divide-y divide-line">
        {cats.map((c) => (
          <form key={c.slug} action={updateCategoryAction} className="grid items-center gap-2 px-4 py-3 md:grid-cols-[32px_1fr_2fr_80px_100px_auto]">
            <input type="hidden" name="slug" value={c.slug} />
            <CategoryIcon name={c.icon} size={18} className={c.kind === "spreadsheet" ? "text-mint" : "text-brand"} />
            <input name="name" defaultValue={c.name} className="input" aria-label="Name" />
            <input name="description" defaultValue={c.description} className="input" aria-label="Description" />
            <input name="sortOrder" type="number" defaultValue={c.sortOrder} className="input" aria-label="Sort order" />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={c.enabled} /> Enabled</label>
            <button className="btn btn-outline btn-sm">Save</button>
          </form>
        ))}
      </div>
    </>
  );
}
