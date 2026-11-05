import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "./db";
import type { User } from "./db/schema";
import { getAccount } from "./billing/entitlements";
import { can } from "./billing/plans";
import { logActivity } from "./activity";
import { UserFacingError } from "./projects";

export async function listTemplates(opts: { kind?: "document" | "spreadsheet"; includeUnpublished?: boolean } = {}) {
  const where = [] as ReturnType<typeof eq>[];
  if (!opts.includeUnpublished) where.push(eq(schema.templates.published, true));
  if (opts.kind) where.push(eq(schema.templates.kind, opts.kind));
  return db.select().from(schema.templates).where(where.length ? and(...where) : undefined).orderBy(desc(schema.templates.featured), asc(schema.templates.createdAt));
}

/** Copy a template into the user's projects (premium templates need a paid plan). */
export async function copyTemplate(user: User, templateId: string): Promise<string> {
  const [t] = await db.select().from(schema.templates).where(and(eq(schema.templates.id, templateId), eq(schema.templates.published, true)));
  if (!t) throw new UserFacingError("Template not found.");
  if (t.premium && !can((await getAccount(user)).entitlement, "premiumTemplate")) throw new UserFacingError("This is a premium template. Upgrade to Creator or Pro to use it.");
  const [p] = await db.insert(schema.projects).values({ userId: user.id, kind: t.kind, categorySlug: t.categorySlug, title: t.title, status: "ready", spec: t.spec, fromTemplateId: t.id }).returning();
  await db.update(schema.templates).set({ uses: sql`${schema.templates.uses} + 1` }).where(eq(schema.templates.id, t.id));
  await logActivity(user.id, "template.used", { templateId: t.id, projectId: p.id });
  return p.id;
}
