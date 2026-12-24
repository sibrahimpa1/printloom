import { lt, sql } from "drizzle-orm";
import { db, schema } from "../db";
import { dropOldBatches, recoverBatches } from "./run-batch";
import { recoverGenerations } from "./run-generation";

/** Runs in the worker every half minute. Every step is safe to run from several workers at once. */
export async function housekeeping() {
  await recoverGenerations();
  await recoverBatches();
  await dropOldBatches();
  await db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, sql`now()`));
  await db.delete(schema.rateLimits).where(lt(schema.rateLimits.windowStart, sql`now() - interval '1 day'`));
  // Deleted products can be brought back for 30 days.
  await db.delete(schema.projects).where(lt(schema.projects.deletedAt, sql`now() - interval '30 days'`));
}
