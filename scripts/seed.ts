/**
 * Seeds categories, the template library and, on this machine only, an admin and a demo customer.
 * Idempotent: safe to run on every deploy. Usage: npm run db:seed
 */
import "dotenv/config";
import { eq, sql } from "drizzle-orm";
import { db, schema, sql as pg } from "../src/lib/db";
import { CATEGORIES, getCategory } from "../src/lib/catalog";
import { demoDocument } from "../src/lib/ai/demo";
import { assembleDoc, sheetTheme } from "../src/lib/ai/assemble";
import { buildSheetSpec, getBlueprint } from "../src/lib/sheet/blueprints";
import { env } from "../src/lib/env";
import { hashPassword } from "../src/lib/auth/password";
import { startDemoSubscription } from "../src/lib/billing/demo";
import { getPreset } from "../src/lib/doc/themes";
import { docSpecSchema, type Block, type DocSpec } from "../src/lib/doc/types";
import type { SheetSpec } from "../src/lib/sheet/types";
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

/** An invitation that is made for a run: every guest gets their own name, table and reply date. */
function guestInvitation(): DocSpec {
  const b = (id: string, x: object) => ({ id, ...x }) as Block;
  return docSpecSchema.parse({
    version: 1, kind: "document", title: "Orchard supper", category: "invitation",
    theme: { ...getPreset("botanical").theme, pageSize: "a4" },
    print: { target: "shop", bleed: true, marks: true },
    variables: [{ name: "guest_name", sample: "Ada Lindqvist" }, { name: "table", sample: "4" }, { name: "reply_by", sample: "1 May" }],
    pages: [
      { id: "front", layout: "centered", blocks: [
        b("kicker", { type: "paragraph", text: "Dear" }),
        b("name", { type: "heading", level: 1, text: "{{guest_name}}" }),
        b("rule", { type: "divider" }),
        b("invite", { type: "paragraph", text: "Join us for supper under the apple trees at Hollin Farm, Saturday 22 May, from six in the evening until the lanterns go out." }),
        b("seat", { type: "heading", level: 2, text: "You are at table {{table}}" }),
        b("reply", { type: "paragraph", text: "Please reply by {{reply_by}}." }),
      ] },
      { id: "back", layout: "standard", blocks: [
        b("back-title", { type: "heading", level: 2, text: "The evening" }),
        b("plan", { type: "table", columns: ["Time", "What"], rows: [["18:00", "Cider and bread by the press"], ["19:00", "Supper at the long tables"], ["20:30", "Music in the barn"], ["22:00", "Lantern walk"]] }),
        b("bring", { type: "checklist", items: ["Flat shoes, the grass is uneven", "A jumper for after dark", "An instrument, if you play one"] }),
        b("how", { type: "callout", tone: "info", title: "Getting there", text: "Park in the top field and follow the white flags." }),
      ] },
    ],
  });
}

/** A customer with work in progress, so a fresh local copy has something to open. Never created on a deployed app. */
async function demoCustomer() {
  const email = process.env.E2E_USER_EMAIL?.toLowerCase(), password = process.env.E2E_USER_PASSWORD;
  if (!env.isLocal || !email || !password) return;
  const [user] = await db.insert(schema.users).values({ email, name: "Mara Holt", passwordHash: await hashPassword(password) }).onConflictDoNothing().returning();
  if (!user) return;
  await startDemoSubscription(user.id, "creator", "year");
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);
  const from = async (slug: string) => (await db.select().from(schema.templates).where(eq(schema.templates.slug, slug)))[0];
  const add = async (slug: string, title: string, edited: number, edit: (spec: never) => unknown = (x) => x) => {
    const t = await from(slug);
    const spec = { ...(edit(structuredClone(t.spec) as never) as object), title };
    const [p] = await db.insert(schema.projects).values({ userId: user.id, kind: t.kind, categorySlug: t.categorySlug, title, spec, status: "ready", version: 9, fromTemplateId: t.id, createdAt: minutesAgo(edited + 6000), updatedAt: minutesAgo(edited) }).returning();
    return p;
  };

  await add("launch-checklist", "Market stall checklist", 9000);
  await add("monthly-budget-sheet", "Household budget", 3100, (s: SheetSpec) => {
    // One figure typed over a formula and one amount stored as text: the slips the formula check is for.
    const cells = s.sheets.flatMap((sheet) => sheet.rows.flatMap((row, r) => row.map((c, col) => ({ sheet, r, col, c }))));
    const inColumn = cells.filter(({ sheet, r, col, c }) => c?.f && !["total", "kpi"].includes(c.s ?? "") && sheet.rows[r - 1]?.[col]?.f && sheet.rows[r + 1]?.[col]?.f);
    const typed = inColumn[2], amount = cells.filter(({ c }) => typeof c?.v === "number" && c.fmt === "currency")[3];
    if (typed) typed.sheet.rows[typed.r][typed.col] = { ...typed.c, f: undefined, v: 120 };
    if (amount) amount.sheet.rows[amount.r][amount.col] = { ...amount.c, v: String(amount.c!.v) };
    return s;
  });
  await add("botanical-calendar", "Garden year", 1500);
  await add("guest-invitation", "Orchard supper", 190);

  // The workbook has a history: an outline, the version a client saw, and today's draft with too much on one page.
  const p = await add("self-care-workbook", "Quiet weekend workbook", 12, (s: DocSpec) => {
    const page = s.pages[2];
    page.blocks.push({ id: "extra-lines", type: "lines", count: 18, label: "What I noticed" }, { id: "photo", type: "image", height: 200, caption: "" });
    const text = s.pages[1].blocks.find((b) => b.type === "paragraph");
    if (text?.type === "paragraph") text.text = "Work through this at your own pace. Skip anything that does not help, and come back to the pages that do.";
    return s;
  });
  const first = (await from("self-care-workbook")).spec as DocSpec;
  const outline = { ...first, title: "Weekend workbook", pages: first.pages.slice(0, 4) };
  const sent = { ...first, title: "Quiet weekend workbook", theme: { ...first.theme, baseSize: first.theme.baseSize + 0.5 } };
  await db.insert(schema.projectVersions).values([
    { projectId: p.id, number: 2, spec: outline, createdAt: minutesAgo(5900) },
    { projectId: p.id, number: 5, name: "Sent to Ines", spec: sent, createdAt: minutesAgo(1450) },
    { projectId: p.id, number: 7, spec: { ...sent, theme: first.theme }, createdAt: minutesAgo(300) },
  ]);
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

  await db.insert(schema.templates).values({ slug: "guest-invitation", title: "Orchard supper", description: "An invitation with each guest's name, table and reply date.", categorySlug: "invitation", kind: "document", spec: guestInvitation(), premium: false, featured: true }).onConflictDoNothing();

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
