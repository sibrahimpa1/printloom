/**
 * Seeds categories, the template library and, on this machine only, an admin and a demo customer.
 * Idempotent: safe to run on every deploy. Usage: npm run db:seed
 */
import "dotenv/config";
import { eq, sql } from "drizzle-orm";
import { db, schema, sql as pg } from "../src/lib/db";
import { CATEGORIES } from "../src/lib/catalog";
import { DEMO_CUSTOMER, demoProducts, templateLibrary } from "../src/lib/demo-data";
import { env } from "../src/lib/env";
import { hashPassword } from "../src/lib/auth/password";
import { startDemoSubscription } from "../src/lib/billing/demo";
import type { DocSpec } from "../src/lib/doc/types";
import type { SheetSpec } from "../src/lib/sheet/types";

/** A customer with work in progress, so a fresh local copy has something to open. Never created on a deployed app. */
async function demoCustomer() {
  const email = process.env.E2E_USER_EMAIL?.toLowerCase(), password = process.env.E2E_USER_PASSWORD;
  if (!env.isLocal || !email || !password) return;
  const [user] = await db.insert(schema.users).values({ email, name: DEMO_CUSTOMER, passwordHash: await hashPassword(password) }).onConflictDoNothing().returning();
  if (!user) return;
  await startDemoSubscription(user.id, "creator", "year");
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);
  const library = new Map((await db.select().from(schema.templates)).map((t) => [t.slug, t]));
  for (const p of demoProducts((slug) => library.get(slug)!.spec as DocSpec | SheetSpec)) {
    const t = library.get(p.template)!;
    const [row] = await db.insert(schema.projects).values({ userId: user.id, kind: t.kind, categorySlug: t.categorySlug, title: p.title, spec: p.spec, status: "ready", version: p.version, fromTemplateId: t.id, createdAt: minutesAgo(p.minutesAgo + 6000), updatedAt: minutesAgo(p.minutesAgo) }).returning({ id: schema.projects.id });
    if (p.versions.length) await db.insert(schema.projectVersions).values(p.versions.map((v) => ({ projectId: row.id, number: v.number, name: v.name, spec: v.spec, createdAt: minutesAgo(v.minutesAgo) })));
  }
  for (const [category, credits, ago, status] of [["planner", 2, 400, "succeeded"], ["workbook", 2, 5950, "succeeded"], ["invitation", 1, 7300, "failed"], ["budget-planner", 1, 9100, "succeeded"]] as const) {
    await db.insert(schema.aiUsage).values({ userId: user.id, kind: category === "budget-planner" ? "spreadsheet" : "document", categorySlug: category, credits, status, model: "demo", durationMs: 900, createdAt: minutesAgo(ago) });
  }
  console.log(`Created demo customer ${email}`);
}

async function main() {
  // Categories (keep admin edits: only insert missing ones).
  for (const [i, c] of CATEGORIES.entries()) {
    await db.insert(schema.categories).values({ slug: c.slug, name: c.name, kind: c.kind, description: c.description, icon: c.icon, sortOrder: i }).onConflictDoNothing();
  }

  for (const t of templateLibrary()) await db.insert(schema.templates).values(t).onConflictDoNothing();

  const email = (process.env.SEED_ADMIN_EMAIL ?? "admin@printloom.local").toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  const [existing] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  // The example password is public, so it may only ever protect a database on this machine.
  if (password === "printloom-admin-dev" && !env.isLocal) throw new Error("Set your own SEED_ADMIN_PASSWORD before seeding a deployed app.");
  if (!existing && password) {
    await db.insert(schema.users).values({ email, name: "Printloom Admin", role: "admin", passwordHash: await hashPassword(password) });
    console.log(`Created admin ${email}`);
  } else if (existing && existing.role !== "admin") {
    await db.update(schema.users).set({ role: "admin" }).where(eq(schema.users.id, existing.id));
  }
  await demoCustomer();
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.templates);
  console.log(`Seeded ${CATEGORIES.length} categories, ${n} templates.`);
  await pg.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
