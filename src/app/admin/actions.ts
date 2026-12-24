"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/session";
import { shareAssets } from "@/lib/storage";
import type { DocSpec } from "@/lib/doc/types";
import { isUuid } from "@/lib/names";
import { logActivity } from "@/lib/activity";

// Every admin mutation re-checks the role server-side and is written to the activity log.

const userIdOf = (form: FormData) => z.uuid().safeParse(form.get("userId")).data ?? null;

export async function grantCreditsAction(form: FormData) {
  const admin = await requireAdmin();
  const userId = userIdOf(form);
  if (!userId) return;
  const amount = Math.max(-1000, Math.min(1000, Math.trunc(Number(form.get("amount")) || 0)));
  if (!amount) return;
  await db.update(schema.users).set({ bonusCredits: sql`greatest(0, ${schema.users.bonusCredits} + ${amount})` }).where(eq(schema.users.id, userId));
  await logActivity(admin.id, "admin.credits_granted", { userId, amount });
  revalidatePath(`/admin/customers/${userId}`);
}

export async function setUserFlagAction(form: FormData) {
  const admin = await requireAdmin();
  const userId = userIdOf(form);
  if (!userId) return;
  const flag = String(form.get("flag"));
  if (userId === admin.id) return; // don't lock yourself out
  if (flag === "admin" || flag === "user") await db.update(schema.users).set({ role: flag }).where(eq(schema.users.id, userId));
  if (flag === "disable" || flag === "enable") {
    await db.update(schema.users).set({ disabled: flag === "disable" }).where(eq(schema.users.id, userId));
    if (flag === "disable") await db.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
  }
  await logActivity(admin.id, "admin.user_updated", { userId, flag });
  revalidatePath(`/admin/customers/${userId}`);
}

export async function updateTemplateAction(form: FormData) {
  const admin = await requireAdmin();
  const id = String(form.get("id"));
  const field = String(form.get("field"));
  if (field === "delete") {
    await db.delete(schema.templates).where(eq(schema.templates.id, id));
  } else if (["published", "premium", "featured"].includes(field)) {
    const value = form.get("value") === "true";
    await db.update(schema.templates).set({ [field]: value }).where(eq(schema.templates.id, id));
  }
  await logActivity(admin.id, "admin.template_updated", { id, field });
  revalidatePath("/admin/templates");
}

export async function templateFromProjectAction(form: FormData) {
  const admin = await requireAdmin();
  // Your own products only: a customer's work is never publishable from here.
  const projectId = String(form.get("projectId")).trim();
  const [p] = isUuid(projectId) ? await db.select().from(schema.projects).where(and(eq(schema.projects.id, projectId), eq(schema.projects.userId, admin.id))) : [];
  if (!p?.spec) redirect("/admin/templates?error=project-not-found");
  if (p.kind === "document") await shareAssets(p.spec as DocSpec);
  const title = String(form.get("title") || p.title).slice(0, 120);
  const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${Date.now().toString(36)}`;
  await db.insert(schema.templates).values({ slug, title, description: String(form.get("description") ?? ""), categorySlug: p.categorySlug, kind: p.kind, spec: p.spec, premium: form.get("premium") === "on", published: true });
  await logActivity(admin.id, "admin.template_created", { projectId, slug });
  revalidatePath("/admin/templates");
}

export async function updateCategoryAction(form: FormData) {
  const admin = await requireAdmin();
  const slug = String(form.get("slug"));
  await db.update(schema.categories).set({
    name: String(form.get("name")).slice(0, 60),
    description: String(form.get("description")).slice(0, 200),
    sortOrder: Math.trunc(Number(form.get("sortOrder")) || 0),
    enabled: form.get("enabled") === "on",
  }).where(eq(schema.categories.slug, slug));
  await logActivity(admin.id, "admin.category_updated", { slug });
  revalidatePath("/admin/categories");
}
