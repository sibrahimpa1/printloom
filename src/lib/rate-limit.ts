import { eq, sql } from "drizzle-orm";
import { db, schema } from "./db";

/**
 * Count one hit against `key` and say whether it is still within the limit.
 * One upsert, so parallel requests can't all read the same old count.
 */
export async function allow(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const t = schema.rateLimits;
  const expired = sql`${t.windowStart} < now() - make_interval(secs => ${windowSeconds})`;
  const [row] = await db
    .insert(t)
    .values({ key, count: 1 })
    .onConflictDoUpdate({
      target: t.key,
      set: { count: sql`case when ${expired} then 1 else ${t.count} + 1 end`, windowStart: sql`case when ${expired} then now() else ${t.windowStart} end` },
    })
    .returning({ count: t.count });
  return row.count <= limit;
}

export async function clearLimit(key: string) {
  await db.delete(schema.rateLimits).where(eq(schema.rateLimits.key, key));
}
