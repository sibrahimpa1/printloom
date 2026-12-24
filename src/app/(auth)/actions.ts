"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { hashPassword, verifyPassword, passwordProblem } from "@/lib/auth/password";
import { createSession, destroySession, clientIp } from "@/lib/auth/session";
import { logActivity } from "@/lib/activity";
import { allow, clearLimit } from "@/lib/rate-limit";
import { safePath } from "@/lib/http";

export interface AuthState { error?: string; email?: string }

const safeNext = (n: FormDataEntryValue | null) => safePath(n, "/app");
const QUARTER_HOUR = 15 * 60;

// Verified against when the email is unknown, so timing doesn't reveal which accounts exist.
let dummyHash: Promise<string> | null = null;

const emailSchema = z.string().trim().toLowerCase().email().max(200);

export async function signupAction(_: AuthState, form: FormData): Promise<AuthState> {
  const email = emailSchema.safeParse(form.get("email"));
  const name = String(form.get("name") ?? "").trim().slice(0, 80);
  const password = String(form.get("password") ?? "");
  if (!email.success) return { error: "Please enter a valid email address." };
  const problem = passwordProblem(password);
  if (problem) return { error: problem, email: email.data };
  const ip = await clientIp();
  if (ip && !(await allow(`signup:ip:${ip}`, 10, 3600))) return { error: "Too many new accounts from this address. Try again in an hour.", email: email.data };
  const existing = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email.data));
  if (existing.length) return { error: "An account with this email already exists. Log in instead.", email: email.data };
  const [user] = await db.insert(schema.users).values({ email: email.data, name, passwordHash: await hashPassword(password) }).onConflictDoNothing().returning();
  // Two sign-ups for one address at the same moment: the unique index picks the winner.
  if (!user) return { error: "An account with this email already exists. Log in instead.", email: email.data };
  await createSession(user.id);
  await logActivity(user.id, "auth.signup", { email: user.email }, ip);
  redirect(safeNext(form.get("next")));
}

export async function loginAction(_: AuthState, form: FormData): Promise<AuthState> {
  const email = emailSchema.safeParse(form.get("email"));
  const password = String(form.get("password") ?? "");
  if (!email.success) return { error: "Please enter a valid email address." };
  const ip = await clientIp();
  // Every attempt is counted before the password is checked, so parallel guesses can't slip past the limit.
  // With a known address the tight limit is per address, so a stranger can't lock someone else out.
  const pair = `login:${email.data}:${ip ?? "any"}`;
  const within = (await allow(pair, 8, QUARTER_HOUR)) && (!ip || ((await allow(`login:ip:${ip}`, 60, QUARTER_HOUR)) && (await allow(`login:email:${email.data}`, 60, QUARTER_HOUR))));
  if (!within) {
    return { error: "Too many failed attempts. Please wait 15 minutes and try again.", email: email.data };
  }
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email.data));
  // Always run a hash verification so response time doesn't reveal whether the email exists.
  dummyHash ??= hashPassword("printloom-timing-equaliser");
  const ok = await verifyPassword(user?.passwordHash ?? (await dummyHash), password);
  if (!user || !ok || user.disabled) {
    await logActivity(user?.id ?? null, "auth.login_failed", { email: email.data }, ip);
    return { error: "Email or password is incorrect.", email: email.data };
  }
  await clearLimit(pair);
  await createSession(user.id);
  await db.update(schema.users).set({ lastSeenAt: new Date() }).where(eq(schema.users.id, user.id));
  await logActivity(user.id, "auth.login", {}, ip);
  redirect(safeNext(form.get("next")));
}

export async function logoutAction() {
  await destroySession();
  redirect("/");
}
