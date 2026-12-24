import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { getAccount } from "@/lib/billing/entitlements";
import { getCategory } from "@/lib/catalog";
import { PageHead } from "@/components/card";
import { GeneratorForm } from "./generator-form";

export const metadata = { title: "New product" };

export default async function NewPage({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const user = await requireUser();
  const acc = await getAccount(user);
  const rows = await db.select().from(schema.categories).where(eq(schema.categories.enabled, true)).orderBy(asc(schema.categories.sortOrder));
  const categories = rows.map((c) => ({ slug: c.slug, name: c.name, kind: c.kind, defaultPages: getCategory(c.slug)?.defaultPages ?? 4 }));
  const { category } = await searchParams;
  return (
    <>
      <PageHead title="New product" />
      <GeneratorForm categories={categories} maxPages={acc.entitlement.plan.maxPages} creditsLeft={acc.creditsLeft} initialCategory={category} />
    </>
  );
}
