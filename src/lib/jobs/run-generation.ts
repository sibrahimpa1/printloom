import { and, eq, lt, or, sql } from "drizzle-orm";
import { db, schema } from "../db";
import { generateDocument, generateSpreadsheet, UserFacingGenerationError } from "../ai/generate";
import { generateParamsSchema } from "../ai/schemas";
import { logActivity } from "../activity";
import { enqueueGeneration } from "./queue";

const LEASE_MINUTES = 15;
const MAX_ATTEMPTS = 2;
const lease = () => sql`now() + make_interval(mins => ${LEASE_MINUTES})`;

/**
 * Take ownership of a project, atomically. Exactly one worker gets it: a queued one,
 * or one whose previous worker died and let the lease run out.
 */
async function claim(projectId: string) {
  const p = schema.projects;
  const [row] = await db
    .update(p)
    .set({ status: "generating", leaseUntil: lease(), attempts: sql`${p.attempts} + 1`, updatedAt: new Date() })
    .where(and(eq(p.id, projectId), or(eq(p.status, "queued"), and(eq(p.status, "generating"), lt(p.leaseUntil, sql`now()`)))))
    .returning();
  return row ?? null;
}

/** Worker-side handler: run the AI generation for one queued project. Safe to deliver twice. */
export async function runGeneration(projectId: string, usageId: string): Promise<void> {
  const project = await claim(projectId);
  if (!project) return;
  // Only the attempt that holds the claim may write the outcome.
  const mine = and(eq(schema.projects.id, projectId), eq(schema.projects.status, "generating"), eq(schema.projects.attempts, project.attempts));
  const started = Date.now();
  try {
    const params = generateParamsSchema.parse(project.params);
    const result = params.kind === "spreadsheet" ? await generateSpreadsheet(params) : await generateDocument(params);
    const stored = await db.transaction(async (tx) => {
      const done = await tx.update(schema.projects).set({
        status: "ready", error: null, leaseUntil: null, spec: result.spec, title: result.spec.title.slice(0, 200), version: 1, updatedAt: new Date(),
      }).where(mine).returning({ id: schema.projects.id });
      if (!done.length) return false;
      await tx.update(schema.aiUsage).set({
        status: "succeeded", model: result.model, demo: result.demo, inputTokens: result.inputTokens, outputTokens: result.outputTokens,
        costUsd: result.costUsd.toFixed(6), durationMs: Date.now() - started,
      }).where(eq(schema.aiUsage.id, usageId));
      return true;
    });
    if (stored) await logActivity(project.userId, "project.generated", { projectId, category: project.categorySlug, demo: result.demo, ms: Date.now() - started });
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    console.error(`[generate] ${projectId} failed:`, detail);
    const shown = e instanceof UserFacingGenerationError ? e.message : "Something went wrong while generating.";
    if (await fail(project.id, usageId, shown, Date.now() - started, project.attempts)) {
      await logActivity(project.userId, "project.generation_failed", { projectId, error: detail.slice(0, 200) });
    }
  }
}

/** Mark a project failed and give its credits back, together or not at all. */
async function fail(projectId: string, usageId: string | null, message: string, durationMs: number | null, attempt: number): Promise<boolean> {
  return db.transaction(async (tx) => {
    const p = schema.projects;
    const rows = await tx.update(p).set({ status: "failed", error: message, leaseUntil: null, updatedAt: new Date() }).where(and(eq(p.id, projectId), eq(p.status, "generating"), eq(p.attempts, attempt))).returning({ id: p.id });
    if (!rows.length) return false;
    // Failed generations don't consume credits.
    await tx.update(schema.aiUsage).set({ status: "failed", ...(durationMs === null ? {} : { durationMs }) }).where(and(eq(schema.aiUsage.projectId, projectId), eq(schema.aiUsage.status, "pending"), usageId ? eq(schema.aiUsage.id, usageId) : undefined));
    return true;
  });
}

/**
 * Recover work that a crash left behind: expired leases, and projects that were
 * saved but never reached the queue. Tried again once, then failed with a refund.
 */
export async function recoverGenerations(enqueue: typeof enqueueGeneration = enqueueGeneration): Promise<number> {
  const p = schema.projects;
  const stuck = await db.select({ id: p.id, status: p.status, attempts: p.attempts }).from(p).where(or(
    and(eq(p.status, "generating"), lt(p.leaseUntil, sql`now()`)),
    and(eq(p.status, "generating"), sql`${p.leaseUntil} is null and ${p.updatedAt} < now() - make_interval(mins => ${LEASE_MINUTES})`),
    and(eq(p.status, "queued"), sql`${p.updatedAt} < now() - interval '10 minutes'`),
  )).limit(50);
  for (const s of stuck) {
    const [usage] = await db.select({ id: schema.aiUsage.id }).from(schema.aiUsage).where(and(eq(schema.aiUsage.projectId, s.id), eq(schema.aiUsage.status, "pending"))).limit(1);
    if (usage && s.attempts < MAX_ATTEMPTS) {
      await db.update(p).set({ status: "queued", leaseUntil: null, updatedAt: new Date() }).where(and(eq(p.id, s.id), eq(p.status, s.status), eq(p.attempts, s.attempts)));
      await enqueue({ projectId: s.id, usageId: usage.id });
    } else {
      if (s.status === "queued") await db.update(p).set({ status: "generating" }).where(and(eq(p.id, s.id), eq(p.status, "queued")));
      await fail(s.id, usage?.id ?? null, "The generation was interrupted.", null, s.attempts);
    }
  }
  return stuck.length;
}
