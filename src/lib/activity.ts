import { db, schema } from "./db";

export async function logActivity(userId: string | null, action: string, detail?: Record<string, unknown>, ip?: string | null) {
  await db.insert(schema.activity).values({ userId, action, detail: detail ?? null, ip: ip ?? null });
}
