import { and, count, desc, eq, ilike, isNull } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { contains } from "@/lib/http";
import { PER_PAGE, ProductList, readQuery } from "@/components/product-list";

export const metadata = { title: "Products" };

export default async function Products({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string; page?: string }> }) {
  const user = await requireUser();
  const query = readQuery(await searchParams);
  const t = schema.projects;
  const mine = and(eq(t.userId, user.id), isNull(t.deletedAt));
  const where = and(mine, query.kind ? eq(t.kind, query.kind) : undefined, query.q ? ilike(t.title, contains(query.q)) : undefined);
  const [[{ total }], [{ all }], rows] = await Promise.all([
    db.select({ total: count() }).from(t).where(where),
    db.select({ all: count() }).from(t).where(mine),
    db.select().from(t).where(where).orderBy(desc(t.updatedAt)).limit(PER_PAGE).offset((query.page - 1) * PER_PAGE),
  ]);
  return <ProductList query={query} rows={rows} total={total} all={all} />;
}
