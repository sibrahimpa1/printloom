import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt, ne } from "drizzle-orm";
import { db, schema } from "../db";
import { env } from "../env";
import type { User } from "../db/schema";

/**
 * Database sessions: the cookie carries a random 256-bit token; only its SHA-256
 * is stored, so a leaked sessions table can't be replayed.
 */
export const SESSION_COOKIE = "pl_session";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + TTL_MS);
  const ua = (await headers()).get("user-agent")?.slice(0, 300) ?? null;
  await db.insert(schema.sessions).values({ id: sha256(token), userId, expiresAt, userAgent: ua });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.appUrl.startsWith("https://"),
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(schema.sessions).where(eq(schema.sessions.id, sha256(token)));
  jar.delete(SESSION_COOKIE);
}

/** Sign out everywhere except here (after a password change). */
export async function destroyOtherSessions(userId: string) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  await db.delete(schema.sessions).where(and(eq(schema.sessions.userId, userId), token ? ne(schema.sessions.id, sha256(token)) : undefined));
}

export async function getUser(): Promise<User | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const id = sha256(token);
  const rows = await db
    .select({ user: schema.users })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.id, id), gt(schema.sessions.expiresAt, new Date())));
  const row = rows[0];
  if (!row || row.user.disabled) return null;
  return row.user;
}

export async function requireUser(): Promise<User> {
  const u = await getUser();
  if (!u) redirect("/login");
  return u;
}

export async function requireAdmin(): Promise<User> {
  const u = await requireUser();
  if (u.role !== "admin") redirect("/app");
  return u;
}

/**
 * The caller's address, only when a trusted proxy reports it. The last entry is the
 * one our proxy appended; anything before it was written by the caller.
 */
export async function clientIp(): Promise<string | null> {
  if (!env.trustProxy) return null;
  return (await headers()).get("x-forwarded-for")?.split(",").at(-1)?.trim() || null;
}
