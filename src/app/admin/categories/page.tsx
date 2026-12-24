import { asc } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { PageTitle } from "@/components/admin-ui";
import { updateCategoryAction } from "../actions";

export const metadata = { title: "Categories" };

export default async function AdminCategories() {
  const cats = await db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder));
  return (
    <>
      <PageTitle title="Categories" />
      <div className="divide-y divide-line">
        {cats.map((c) => (
          <form key={c.slug} action={updateCategoryAction} className="grid grid-cols-[1fr_72px] items-center gap-2 py-2 md:grid-cols-[180px_1fr_72px_80px_auto]">
            <input type="hidden" name="slug" value={c.slug} />
            <input name="name" defaultValue={c.name} className="input" aria-label={`Name of ${c.name}`} />
            <input name="description" defaultValue={c.description} className="input order-last col-span-2 md:order-none md:col-span-1" aria-label={`Description of ${c.name}`} />
            <input name="sortOrder" type="number" defaultValue={c.sortOrder} className="input" aria-label={`Position of ${c.name}`} />
            <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={c.enabled} className="size-4 accent-brand" />Shown</label>
            <button className="btn btn-outline btn-sm" aria-label={`Save ${c.name}`}>Save</button>
          </form>
        ))}
      </div>
    </>
  );
}
