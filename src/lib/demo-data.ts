import { getCategory } from "./catalog";
import { sheetTheme } from "./ai/assemble";
import { sampleDocument } from "./ai/sample";
import { getPreset } from "./doc/themes";
import { docSpecSchema, type Block, type DocSpec } from "./doc/types";
import type { Kind } from "./project-rules";
import { buildSheetSpec, getBlueprint } from "./sheet/blueprints";
import type { SheetSpec } from "./sheet/types";

/** The template library and the demo customer's products. The seed script writes them to the database; the static demo keeps them in the browser. */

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
export function guestInvitation(): DocSpec {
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

export interface TemplateSeed { slug: string; title: string; description: string; categorySlug: string; kind: Kind; spec: DocSpec | SheetSpec; premium: boolean; featured: boolean }

export function templateLibrary(): TemplateSeed[] {
  return [
    ...DOC_TEMPLATES.map((t): TemplateSeed => ({
      slug: t.slug, title: t.topic, description: t.description, categorySlug: t.category, kind: "document", premium: t.premium, featured: !!t.featured,
      spec: sampleDocument({ kind: "document", category: t.category, topic: t.topic, niche: t.niche, audience: t.audience, styleId: t.style, pages: t.pages, tone: "Warm", pageSize: "letter", currency: "USD", instructions: "" }),
    })),
    ...SHEET_TEMPLATES.map((t): TemplateSeed => {
      const bp = getBlueprint(getCategory(t.category)!.blueprint!);
      return {
        slug: t.slug, title: t.topic, description: t.description, categorySlug: t.category, kind: "spreadsheet", premium: t.premium, featured: !!t.featured,
        spec: buildSheetSpec(bp.id, bp.demo({ niche: t.niche, title: t.topic, currency: "USD" }), { title: t.topic, currency: "USD", category: t.category, theme: sheetTheme(t.style) }),
      };
    }),
    { slug: "guest-invitation", title: "Orchard supper", description: "An invitation with each guest's name, table and reply date.", categorySlug: "invitation", kind: "document", spec: guestInvitation(), premium: false, featured: true },
  ];
}

export interface VersionSeed { number: number; name?: string; spec: DocSpec | SheetSpec; minutesAgo: number }
export interface ProductSeed { template: string; title: string; spec: DocSpec | SheetSpec; version: number; minutesAgo: number; versions: VersionSeed[] }

export const DEMO_CUSTOMER = "Mara Holt";

/** A customer's work in progress. `from` gives the spec of a template. */
export function demoProducts(from: (slug: string) => DocSpec | SheetSpec): ProductSeed[] {
  const add = <S extends DocSpec | SheetSpec>(template: string, title: string, minutesAgo: number, edit: (spec: S) => S = (x) => x): ProductSeed =>
    ({ template, title, minutesAgo, version: 9, versions: [], spec: { ...edit(structuredClone(from(template)) as S), title } });

  // The workbook has a history: an outline, the version a client saw, and today's draft with too much on one page.
  const workbook = add<DocSpec>("self-care-workbook", "Quiet weekend workbook", 12, (s) => {
    s.pages[2].blocks.push({ id: "extra-lines", type: "lines", count: 18, label: "What I noticed" }, { id: "photo", type: "image", height: 200, caption: "" });
    const text = s.pages[1].blocks.find((b) => b.type === "paragraph");
    if (text?.type === "paragraph") text.text = "Work through this at your own pace. Skip anything that does not help, and come back to the pages that do.";
    return s;
  });
  const first = from("self-care-workbook") as DocSpec;
  const sent = { ...first, title: "Quiet weekend workbook", theme: { ...first.theme, baseSize: first.theme.baseSize + 0.5 } };
  workbook.versions = [
    { number: 2, spec: { ...first, title: "Weekend workbook", pages: first.pages.slice(0, 4) }, minutesAgo: 5900 },
    { number: 5, name: "Sent to Ines", spec: sent, minutesAgo: 1450 },
    { number: 7, spec: { ...sent, theme: first.theme }, minutesAgo: 300 },
  ];

  return [
    add("launch-checklist", "Market stall checklist", 9000),
    add<SheetSpec>("monthly-budget-sheet", "Household budget", 3100, (s) => {
      // One figure typed over a formula and one amount stored as text: the slips the formula check is for.
      const cells = s.sheets.flatMap((sheet) => sheet.rows.flatMap((row, r) => row.map((c, col) => ({ sheet, r, col, c }))));
      const inColumn = cells.filter(({ sheet, r, col, c }) => c?.f && !["total", "kpi"].includes(c.s ?? "") && sheet.rows[r - 1]?.[col]?.f && sheet.rows[r + 1]?.[col]?.f);
      const typed = inColumn[2], amount = cells.filter(({ c }) => typeof c?.v === "number" && c.fmt === "currency")[3];
      if (typed) typed.sheet.rows[typed.r][typed.col] = { ...typed.c, f: undefined, v: 120 };
      if (amount) amount.sheet.rows[amount.r][amount.col] = { ...amount.c, v: String(amount.c!.v) };
      return s;
    }),
    add("botanical-calendar", "Garden year", 1500),
    add("guest-invitation", "Orchard supper", 190),
    workbook,
  ];
}
