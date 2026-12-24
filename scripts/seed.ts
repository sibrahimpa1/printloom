/**
 * Seeds categories, the template library and a local admin account.
 * Idempotent: safe to run on every deploy. Usage: npm run db:seed
 */
import "dotenv/config";
import { eq, sql } from "drizzle-orm";
import { db, schema, sql as pg } from "../src/lib/db";
import { CATEGORIES, getCategory } from "../src/lib/catalog";
import { demoDocument } from "../src/lib/ai/demo";
import { assembleDoc, sheetTheme } from "../src/lib/ai/generate";
import { buildSheetSpec, getBlueprint } from "../src/lib/sheet/blueprints";
import { env } from "../src/lib/env";
import { hashPassword } from "../src/lib/auth/password";
import type { GenerateParams } from "../src/lib/ai/schemas";

const DOC_TEMPLATES: { slug: string; category: string; topic: string; niche: string; audience: string; style: string; pages: number; premium: boolean; featured?: boolean; description: string }[] = [
  { slug: "calm-mornings-ebook", category: "ebook", topic: "Calm Mornings", niche: "Mindfulness", audience: "Busy professionals", style: "minimal", pages: 8, premium: false, featured: true, description: "An 8-page e-book on building a peaceful morning routine." },
  { slug: "boho-life-planner", category: "planner", topic: "The Intentional Year Planner", niche: "Productivity", audience: "Creatives", style: "boho", pages: 8, premium: true, featured: true, description: "Goals, monthly calendar, weekly and daily pages in warm boho tones." },
  { slug: "self-care-workbook", category: "workbook", topic: "Self-Care Reset Workbook", niche: "Self-care", audience: "Moms", style: "pastel", pages: 7, premium: false, featured: true, description: "Reflection prompts, action tables and a gentle reset plan." },
  { slug: "botanical-calendar", category: "calendar", topic: "Botanical Wall Calendar", niche: "Gardening", audience: "Home gardeners", style: "botanical", pages: 13, premium: true, description: "Cover plus twelve month pages with seasonal garden notes." },
  { slug: "garden-wedding-invite", category: "invitation", topic: "Emma & James", niche: "Weddings & events", audience: "Couples", style: "romantic", pages: 1, premium: false, featured: true, description: "Elegant script wedding invitation, ready to personalise." },
  { slug: "gratitude-journal", category: "journal", topic: "Daily Gratitude Journal", niche: "Mindfulness", audience: "Beginners", style: "elegant", pages: 8, premium: true, description: "Guided daily prompts, three good things and free writing." },
  { slug: "kids-chore-pack", category: "kids-activity", topic: "Super Helpers Activity Pack", niche: "Parenting", audience: "Kids 6–10", style: "playful", pages: 5, premium: false, description: "Bright activity sheets with questions and trackers." },
  { slug: "launch-checklist", category: "checklist", topic: "Etsy Shop Launch Checklist", niche: "Etsy sellers", audience: "Entrepreneurs", style: "modern-bold", pages: 3, premium: false, description: "Everything to do before, during and after opening your shop." },
  { slug: "meal-prep-recipes", category: "recipe-book", topic: "30-Minute Meal Prep", niche: "Food & cooking", audience: "Busy families", style: "botanical", pages: 6, premium: true, description: "Two-column recipe cards with ingredients, method and tips." },
  { slug: "business-plan-pro", category: "business-plan", topic: "One-Page Business Plan", niche: "Small business", audience: "Entrepreneurs", style: "corporate", pages: 6, premium: true, description: "Step-by-step plan with resources and milestones." },
  { slug: "luxe-habit-tracker", category: "habit-tracker", topic: "Midnight Habit Tracker", niche: "Productivity", audience: "Students", style: "dark-luxe", pages: 3, premium: true, description: "Dark, premium habit grids for 31 days." },
  { slug: "travel-planner", category: "travel-planner", topic: "Weekend Getaway Planner", niche: "Travel", audience: "Couples", style: "modern-bold", pages: 5, premium: false, description: "Itinerary, packing list and budget pages." },
];

const SHEET_TEMPLATES: { slug: string; category: string; topic: string; niche: string; style: string; premium: boolean; featured?: boolean; description: string }[] = [
  { slug: "monthly-budget-sheet", category: "budget-planner", topic: "Monthly Budget Planner", niche: "Personal finance", style: "botanical", premium: false, featured: true, description: "Income, category budgets vs. actuals, transactions log and charts." },
  { slug: "debt-snowball-sheet", category: "debt-payoff", topic: "Debt Freedom Tracker", niche: "Personal finance", style: "corporate", premium: true, featured: true, description: "Avalanche/snowball priorities, payoff schedule and balance chart." },
  { slug: "savings-goals-sheet", category: "savings-tracker", topic: "Savings Goals Tracker", niche: "Personal finance", style: "pastel", premium: false, description: "Goals with progress bars, deposits log and monthly targets." },
  { slug: "shop-dashboard-sheet", category: "business-dashboard", topic: "Etsy Shop Dashboard", niche: "Etsy sellers", style: "modern-bold", premium: true, featured: true, description: "Sales log, KPIs, monthly revenue & profit and product mix charts." },
  { slug: "habit-sheet", category: "habit-sheet", topic: "Monthly Habit Tracker", niche: "Self-care", style: "boho", premium: false, description: "31-day check-ins with drop-downs, rates and charts." },
  { slug: "invoice-sheet", category: "invoice", topic: "Freelance Invoice & Payments", niche: "Small business", style: "elegant", premium: true, description: "Auto-calculating invoice plus a payment-status log." },
];

async function main() {
  // Categories (keep admin edits: only insert missing ones).
  for (const [i, c] of CATEGORIES.entries()) {
    await db.insert(schema.categories).values({ slug: c.slug, name: c.name, kind: c.kind, description: c.description, icon: c.icon, sortOrder: i }).onConflictDoNothing();
  }

  for (const t of DOC_TEMPLATES) {
    const params: GenerateParams = { kind: "document", category: t.category, topic: t.topic, niche: t.niche, audience: t.audience, styleId: t.style, pages: t.pages, tone: "Warm", pageSize: "letter", currency: "USD", instructions: "" };
    const spec = assembleDoc(demoDocument(params), params);
    await db.insert(schema.templates).values({ slug: t.slug, title: t.topic, description: t.description, categorySlug: t.category, kind: "document", spec, premium: t.premium, featured: !!t.featured }).onConflictDoNothing();
  }
  for (const t of SHEET_TEMPLATES) {
    const bp = getBlueprint(getCategory(t.category)!.blueprint!);
    const spec = buildSheetSpec(bp.id, bp.demo({ niche: t.niche, title: t.topic, currency: "USD" }), { title: t.topic, currency: "USD", category: t.category, theme: sheetTheme(t.style) });
    await db.insert(schema.templates).values({ slug: t.slug, title: t.topic, description: t.description, categorySlug: t.category, kind: "spreadsheet", spec, premium: t.premium, featured: !!t.featured }).onConflictDoNothing();
  }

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
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.templates);
  console.log(`Seeded ${CATEGORIES.length} categories, ${n} templates.`);
  await pg.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
