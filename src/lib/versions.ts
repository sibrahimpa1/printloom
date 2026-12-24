import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, schema } from "./db";
import { isUuid } from "./names";
import { AUTO_EVERY_MINUTES, KEEP_AUTOMATIC, MAX_NAMED, copyTitle } from "./project-rules";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const t = schema.projectVersions;

/** Snapshot the product as it is before an edit, at most once every ten minutes. */
export async function autoSnapshot(tx: Tx, project: { id: string; version: number; spec: unknown }) {
  const [last] = await tx.select({ recent: sql<boolean>`${t.createdAt} > now() - make_interval(mins => ${AUTO_EVERY_MINUTES})` }).from(t).where(eq(t.projectId, project.id)).orderBy(desc(t.createdAt)).limit(1);
  if (last?.recent) return;
  await tx.insert(t).values({ projectId: project.id, number: project.version, spec: project.spec });
  const old = tx.select({ id: t.id }).from(t).where(and(eq(t.projectId, project.id), isNull(t.name))).orderBy(desc(t.createdAt)).offset(KEEP_AUTOMATIC);
  await tx.delete(t).where(inArray(t.id, old));
}

export async function nameVersion(project: { id: string; version: number; spec: unknown }, name: string) {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(t).where(and(eq(t.projectId, project.id), sql`${t.name} is not null`));
  if (n >= MAX_NAMED) return null;
  const [row] = await db.insert(t).values({ projectId: project.id, number: project.version, name, spec: project.spec }).returning({ id: t.id, name: t.name, createdAt: t.createdAt, number: t.number });
  return row;
}

export const listVersions = (projectId: string) =>
  db.select({ id: t.id, name: t.name, number: t.number, createdAt: t.createdAt }).from(t).where(eq(t.projectId, projectId)).orderBy(desc(t.createdAt)).limit(100);

export async function getVersion(projectId: string, id: string) {
  if (!isUuid(id)) return null;
  const [row] = await db.select().from(t).where(and(eq(t.id, id), eq(t.projectId, projectId)));
  return row ?? null;
}

type Project = typeof schema.projects.$inferSelect;

/** A new product that starts from this one, or from one of its versions. */
export async function copyProject(project: Project, spec: unknown = project.spec): Promise<string> {
  const title = copyTitle(project.title);
  const [row] = await db.insert(schema.projects).values({
    userId: project.userId, kind: project.kind, categorySlug: project.categorySlug, title, spec: { ...(spec as object), title }, params: project.params, fromTemplateId: project.fromTemplateId, status: "ready",
  }).returning({ id: schema.projects.id });
  return row.id;
}
