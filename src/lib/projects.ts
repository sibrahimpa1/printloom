import { and, eq, isNull } from "drizzle-orm";
import { db, schema } from "./db";
import type { User } from "./db/schema";
import { UserFacingError, readBrief } from "./ai/brief";
import { creditsFor } from "./ai/pricing";
import { getAccount, reserveCredits } from "./billing/entitlements";
import { enqueueGeneration } from "./jobs/queue";
import { logActivity } from "./activity";
import { allow } from "./rate-limit";
import { isUuid } from "./names";

export { UserFacingError };

export async function startGeneration(user: User, input: unknown): Promise<string> {
  const { params, category: cat } = readBrief(input);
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
  if (!isUuid(id)) return null;
  const [p] = await db.select().from(schema.projects).where(and(eq(schema.projects.id, id), eq(schema.projects.userId, user.id), isNull(schema.projects.deletedAt)));
  return p ?? null;
}
