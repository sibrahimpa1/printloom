import { and, count, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "./db";
import type { User } from "./db/schema";
import { getAccount } from "./billing/entitlements";
import { can } from "./billing/plans";
import { MAX_ROWS, fileNames } from "./doc/personalise";
import { VARIABLE, variablesUsed } from "./doc/text";
import { isUuid } from "./names";
import type { DocSpec } from "./doc/types";
import { enqueueBatch } from "./jobs/queue";
import { logActivity } from "./activity";

const b = schema.batches, items = schema.batchItems;

export const batchRequest = z.object({
  rows: z.array(z.record(z.string().regex(VARIABLE), z.string().max(300))).min(1).max(MAX_ROWS),
  pattern: z.string().max(120),
  output: z.enum(["zip", "pdf", "sheets"]),
});

export class BatchError extends Error {
  constructor(message: string, public status: number, public upgrade?: string) { super(message); }
}

export async function startBatch(user: User, project: typeof schema.projects.$inferSelect, input: z.infer<typeof batchRequest>): Promise<string> {
  const { entitlement } = await getAccount(user);
  if (!can(entitlement, "export")) throw new BatchError("Personalised runs are part of the Creator and Pro plans.", 402, "/pricing");
  if (input.rows.length > entitlement.plan.maxCopies) throw new BatchError(`The ${entitlement.plan.name} plan prints up to ${entitlement.plan.maxCopies} copies at once.`, 402, "/pricing");
  const spec = project.spec as DocSpec;
  if (!variablesUsed(spec).length) throw new BatchError("Add a variable to the product first.", 400);
  if (input.rows.length * spec.pages.length > 4000) throw new BatchError("That is more than 4,000 pages. Split the list.", 400);
  const names = fileNames(input.pattern, input.rows);
  const id = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${user.id}))`);
    const [{ n }] = await tx.select({ n: count() }).from(b).where(and(eq(b.userId, user.id), inArray(b.status, ["queued", "running"])));
    if (n > 0) throw new BatchError("Another run is still printing. Wait for it or cancel it.", 409);
    const [row] = await tx.insert(b).values({ userId: user.id, projectId: project.id, spec, output: input.output, total: input.rows.length }).returning({ id: b.id });
    await tx.insert(items).values(input.rows.map((values, position) => ({ batchId: row.id, position, values, fileName: names[position] })));
    return row.id;
  });
  try {
    await enqueueBatch(id);
  } catch (e) {
    await db.delete(b).where(eq(b.id, id));
    throw e;
  }
  await logActivity(user.id, "batch.started", { batchId: id, projectId: project.id, copies: input.rows.length });
  return id;
}

export async function listBatches(userId: string, projectId: string) {
  const done = db.select({ batchId: items.batchId, n: count().as("n"), problems: sql<number>`count(*) filter (where ${items.status} = 'problem')`.as("problems") }).from(items).where(ne(items.status, "waiting")).groupBy(items.batchId).as("done");
  return db.select({ id: b.id, status: b.status, output: b.output, total: b.total, error: b.error, createdAt: b.createdAt, done: sql<number>`coalesce(${done.n}, 0)::int`, problems: sql<number>`coalesce(${done.problems}, 0)::int` })
    .from(b).leftJoin(done, eq(done.batchId, b.id)).where(and(eq(b.userId, userId), eq(b.projectId, projectId), ne(b.status, "canceled"))).orderBy(desc(b.createdAt)).limit(10);
}

export async function getBatch(userId: string, id: string) {
  if (!isUuid(id)) return null;
  const [row] = await db.select().from(b).where(and(eq(b.id, id), eq(b.userId, userId)));
  return row ?? null;
}

export const cancelBatch = (id: string) => db.update(b).set({ status: "canceled", leaseUntil: null, finishedAt: new Date() }).where(and(eq(b.id, id), inArray(b.status, ["queued", "running"]))).returning({ id: b.id });
