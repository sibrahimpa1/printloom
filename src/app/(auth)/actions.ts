"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { hashPassword, verifyPassword, passwordProblem } from "@/lib/auth/password";
import { createSession, destroySession, clientIp } from "@/lib/auth/session";
import { logActivity, recentFailedLogins } from "@/lib/activity";

export interface AuthState { error?: string; email?: string }

const safeNext = (n: FormDataEntryValue | null) => {
  const s = typeof n === "string" ? n : "";
  return s.startsWith("/") && !s.startsWith("//") ? s : "/app";
};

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
  const existing = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email.data));
  if (existing.length) return { error: "An account with this email already exists. Log in instead.", email: email.data };
  const [user] = await db.insert(schema.users).values({ email: email.data, name, passwordHash: await hashPassword(password) }).returning();
  await createSession(user.id);
  await logActivity(user.id, "auth.signup", { email: user.email }, await clientIp());
  redirect(safeNext(form.get("next")));
}

export async function loginAction(_: AuthState, form: FormData): Promise<AuthState> {
  const email = emailSchema.safeParse(form.get("email"));
  const password = String(form.get("password") ?? "");
  if (!email.success) return { error: "Please enter a valid email address." };
  const ip = await clientIp();
  if ((await recentFailedLogins(email.data)) >= 8) {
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
  await createSession(user.id);
  await db.update(schema.users).set({ lastSeenAt: new Date() }).where(eq(schema.users.id, user.id));
  await logActivity(user.id, "auth.login", {}, ip);
  redirect(safeNext(form.get("next")));
}

export async function logoutAction() {
  await destroySession();
  redirect("/");
}
