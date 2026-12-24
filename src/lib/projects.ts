import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import { db, schema } from "./db";
import type { User } from "./db/schema";
import { getCategory } from "./catalog";
import { generateParamsSchema, type GenerateParams } from "./ai/schemas";
import { creditsFor } from "./ai/pricing";
import { getAccount, reserveCredits } from "./billing/entitlements";
import { enqueueGeneration } from "./jobs/queue";
import { logActivity } from "./activity";
import { allow } from "./rate-limit";
import { docSpecSchema } from "./doc/types";
import { sheetSpecSchema } from "./sheet/types";

export class UserFacingError extends Error {}

export async function startGeneration(user: User, input: unknown): Promise<string> {
  const parsed = generateParamsSchema.safeParse(input);
  if (!parsed.success) throw new UserFacingError("Please check the form: " + parsed.error.issues.map((i) => i.path.join(".") + " " + i.message).join(", "));
  const params: GenerateParams = parsed.data;
  const cat = getCategory(params.category);
  if (!cat || cat.kind !== params.kind) throw new UserFacingError("Unknown product category.");
  const [catRow] = await db.select().from(schema.categories).where(eq(schema.categories.slug, cat.slug));
  if (catRow && !catRow.enabled) throw new UserFacingError("This category is currently unavailable.");
  const account = await getAccount(user);
  if (params.kind === "document" && params.pages > account.entitlement.plan.maxPages) {
    throw new UserFacingError(`Your ${account.entitlement.plan.name} plan allows up to ${account.entitlement.plan.maxPages} pages. Upgrade for longer products.`);
  }
  if (!(await allow(`generate:${user.id}`, 40, 3600))) throw new UserFacingError("Too many generations in an hour. Take a short break and try again.");
  const credits = creditsFor(params.kind, params.pages);
  const [project] = await db.insert(schema.projects).values({
    userId: user.id, kind: params.kind, categorySlug: cat.slug, title: params.topic, status: "queued", params,
  }).returning();
  let usageId: string | null = null;
  try {
    const usage = await reserveCredits(user, credits, { projectId: project.id, kind: params.kind, categorySlug: cat.slug });
    usageId = usage.id;
    await enqueueGeneration({ projectId: project.id, usageId: usage.id }, account.entitlement.plan.id === "pro" ? 10 : 0);
  } catch (e) {
    // The queue refused the job: hand the reserved credits back along with the project.
    if (usageId) await db.update(schema.aiUsage).set({ status: "failed" }).where(eq(schema.aiUsage.id, usageId));
    await db.delete(schema.projects).where(eq(schema.projects.id, project.id));
    throw e;
  }
  await logActivity(user.id, "project.generation_queued", { projectId: project.id, category: cat.slug, credits });
  return project.id;
}

export async function getOwnedProject(user: Pick<User, "id" | "role">, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [p] = await db.select().from(schema.projects).where(and(eq(schema.projects.id, id), eq(schema.projects.userId, user.id), isNull(schema.projects.deletedAt)));
  return p ?? null;
}

/** Editor position ("continue where you left off"). Bounded, because it is stored as sent. */
export const editorStateSchema = z.record(z.string().max(30), z.union([z.string().max(100), z.number(), z.boolean(), z.null()])).refine((o) => Object.keys(o).length <= 12);

export function validateSpec(kind: "document" | "spreadsheet", spec: unknown) {
  return kind === "document" ? docSpecSchema.parse(spec) : sheetSpecSchema.parse(spec);
}
