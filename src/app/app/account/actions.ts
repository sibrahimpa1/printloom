"use server";

import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { destroyOtherSessions, requireUser } from "@/lib/auth/session";
import { logActivity } from "@/lib/activity";
import { allow } from "@/lib/rate-limit";

export interface PasswordState { error?: string; done?: boolean }

/** Needs the current password, and signs out every other device. */
export async function changePasswordAction(_: PasswordState, form: FormData): Promise<PasswordState> {
  const user = await requireUser();
  if (!(await allow(`password:${user.id}`, 8, 15 * 60))) return { error: "Too many attempts. Wait 15 minutes." };
  if (!(await verifyPassword(user.passwordHash, String(form.get("current") ?? "")))) return { error: "The current password is not right." };
  const next = String(form.get("next") ?? "");
  const problem = passwordProblem(next);
  if (problem) return { error: problem };
  await db.update(schema.users).set({ passwordHash: await hashPassword(next) }).where(eq(schema.users.id, user.id));
  await destroyOtherSessions(user.id);
  await logActivity(user.id, "auth.password_changed");
  return { done: true };
}
