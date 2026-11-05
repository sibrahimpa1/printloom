import { eq } from "drizzle-orm";
import { db, schema } from "../db";
import { generateDocument, generateSpreadsheet } from "../ai/generate";
import { generateParamsSchema } from "../ai/schemas";
import { logActivity } from "../activity";

/** Worker-side handler: run the AI generation for one queued project. */
export async function runGeneration(projectId: string, usageId: string): Promise<void> {
  const [project] = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId));
  if (!project || project.status === "ready") return; // already done (idempotent)
  const started = Date.now();
  await db.update(schema.projects).set({ status: "generating", updatedAt: new Date() }).where(eq(schema.projects.id, projectId));
  try {
    const params = generateParamsSchema.parse(project.params);
    const result = params.kind === "spreadsheet" ? await generateSpreadsheet(params) : await generateDocument(params);
    await db.transaction(async (tx) => {
      await tx.update(schema.projects).set({
        status: "ready",
        error: null,
        spec: result.spec,
        title: result.spec.title.slice(0, 200),
        version: 1,
        updatedAt: new Date(),
      }).where(eq(schema.projects.id, projectId));
      await tx.update(schema.aiUsage).set({
        status: "succeeded",
        model: result.model,
        demo: result.demo,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        costUsd: result.costUsd.toFixed(6),
        durationMs: Date.now() - started,
      }).where(eq(schema.aiUsage.id, usageId));
    });
    await logActivity(project.userId, "project.generated", { projectId, category: project.categorySlug, demo: result.demo, ms: Date.now() - started });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(`[generate] ${projectId} failed:`, message);
    // Failed generations don't consume credits.
    await db.update(schema.aiUsage).set({ status: "failed", durationMs: Date.now() - started }).where(eq(schema.aiUsage.id, usageId));
    await db.update(schema.projects).set({ status: "failed", error: message.slice(0, 500), updatedAt: new Date() }).where(eq(schema.projects.id, projectId));
    await logActivity(project.userId, "project.generation_failed", { projectId, error: message.slice(0, 200) });
  }
}
