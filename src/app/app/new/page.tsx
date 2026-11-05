import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { getAccount } from "@/lib/billing/entitlements";
import { getCategory } from "@/lib/catalog";
import { GeneratorForm } from "./generator-form";

export const metadata = { title: "Create" };

export default async function NewPage({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const user = await requireUser();
  const acc = await getAccount(user);
  const rows = await db.select().from(schema.categories).where(eq(schema.categories.enabled, true)).orderBy(asc(schema.categories.sortOrder));
  const categories = rows.map((c) => ({ slug: c.slug, name: c.name, kind: c.kind, description: c.description, icon: c.icon, defaultPages: getCategory(c.slug)?.defaultPages ?? 4 }));
  const { category } = await searchParams;
  return (
    <div className="mx-auto max-w-6xl px-5 py-8 md:px-8">
      <h1 className="display mb-6 text-3xl font-semibold">Create a new product</h1>
      <GeneratorForm categories={categories} maxPages={acc.entitlement.plan.maxPages} creditsLeft={acc.creditsLeft} initialCategory={category} />
    </div>
  );
}
