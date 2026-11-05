import { and, eq, gt, sql } from "drizzle-orm";
import { db, schema } from "./db";

export async function logActivity(userId: string | null, action: string, detail?: Record<string, unknown>, ip?: string | null) {
  await db.insert(schema.activity).values({ userId, action, detail: detail ?? null, ip: ip ?? null });
}

/** Failed logins for this email in the last 15 minutes (brute-force throttle). */
export async function recentFailedLogins(email: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.activity)
    .where(and(eq(schema.activity.action, "auth.login_failed"), gt(schema.activity.createdAt, new Date(Date.now() - 15 * 60 * 1000)), sql`${schema.activity.detail}->>'email' = ${email}`));
  return row?.n ?? 0;
}
