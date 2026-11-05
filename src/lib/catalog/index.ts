/**
 * Product catalog: what Printloom can make. Categories are seeded into the
 * database (admins can rename / disable / reorder them); the structural hints
 * here drive both the Claude prompt and the offline demo generator.
 */

export type ProductKind = "document" | "spreadsheet";

export interface CategoryDef {
  slug: string;
  name: string;
  kind: ProductKind;
  icon: string;
  description: string;
  /** Default and max page counts for documents. */
  defaultPages?: number;
  /** Structural guidance given to the model and used by the demo generator. */
  structure?: string;
  /** Spreadsheet blueprint id (spreadsheets only). */
  blueprint?: string;
  /** Which demo recipe builds the offline version. */
  recipe?: "ebook" | "planner" | "workbook" | "worksheet" | "calendar" | "invitation" | "checklist" | "journal" | "tracker" | "recipe" | "guide";
}

export const CATEGORIES: CategoryDef[] = [
  { slug: "ebook", name: "E-book", kind: "document", icon: "book-open", recipe: "ebook", defaultPages: 10,
    description: "Long-form guide with chapters, callouts and key takeaways.",
    structure: "Cover, table of contents, 4–8 chapters with headings, paragraphs, lists, callouts and quotes, closing page." },
  { slug: "planner", name: "Planner", kind: "document", icon: "calendar-check", recipe: "planner", defaultPages: 8,
    description: "Goal, weekly and daily planning pages with trackers.",
    structure: "Cover, yearly goals, monthly overview calendar, weekly planner tables, daily schedule pages, habit tracker, notes." },
  { slug: "workbook", name: "Workbook", kind: "document", icon: "notebook-pen", recipe: "workbook", defaultPages: 8,
    description: "Lessons with reflection prompts and exercises.",
    structure: "Cover, how-to-use page, modules each with a short lesson, reflection prompts with writing lines and an action checklist." },
  { slug: "worksheet", name: "Worksheet", kind: "document", icon: "file-pen-line", recipe: "worksheet", defaultPages: 3,
    description: "Printable exercises, fill-in tables and practice questions.",
    structure: "Title, instructions callout, numbered questions with answer lines, fill-in tables, answer key page." },
  { slug: "guide", name: "Guide", kind: "document", icon: "compass", recipe: "guide", defaultPages: 6,
    description: "Step-by-step how-to guide with tips and checklists.",
    structure: "Cover, overview, numbered steps with tips and warnings, resources table, checklist." },
  { slug: "calendar", name: "Calendar", kind: "document", icon: "calendar-days", recipe: "calendar", defaultPages: 13,
    description: "Monthly calendar pages with themed notes.",
    structure: "Cover, then one month per page using calendar blocks with a short theme note per month." },
  { slug: "invitation", name: "Invitation", kind: "document", icon: "mail-open", recipe: "invitation", defaultPages: 1,
    description: "Event invitations: weddings, birthdays, showers, parties.",
    structure: "Single centered page: headline, hosts, event details, date/time/place, RSVP line." },
  { slug: "journal", name: "Journal", kind: "document", icon: "feather", recipe: "journal", defaultPages: 8,
    description: "Guided journal with daily prompts and gratitude pages.",
    structure: "Cover, intention page, daily prompt pages with writing lines, gratitude lists, monthly reflection." },
  { slug: "habit-tracker", name: "Habit Tracker", kind: "document", icon: "list-checks", recipe: "tracker", defaultPages: 4,
    description: "Printable habit, mood and routine trackers.",
    structure: "Cover, habit grid trackers (habits × days), mood tracker, monthly review prompts." },
  { slug: "checklist", name: "Checklist", kind: "document", icon: "square-check", recipe: "checklist", defaultPages: 3,
    description: "Practical checklists for moving, travel, launches and more.",
    structure: "Title, short intro, grouped checklists with headings, notes lines." },
  { slug: "recipe-book", name: "Recipe Book", kind: "document", icon: "chef-hat", recipe: "recipe", defaultPages: 8,
    description: "Cookbook pages with ingredients, steps and nutrition.",
    structure: "Cover, contents, one recipe per page: intro, ingredients list, numbered method, tips callout, servings table." },
  { slug: "meal-planner", name: "Meal Planner", kind: "document", icon: "salad", recipe: "planner", defaultPages: 5,
    description: "Weekly meal plans with grocery lists.",
    structure: "Cover, weekly meal plan tables (days × meals), grocery checklist by aisle, prep notes." },
  { slug: "fitness-plan", name: "Fitness Plan", kind: "document", icon: "dumbbell", recipe: "guide", defaultPages: 6,
    description: "Workout programs with progress logs.",
    structure: "Cover, program overview, weekly workout tables (exercise, sets, reps), progress tracker grids, tips." },
  { slug: "lesson-plan", name: "Lesson Plan", kind: "document", icon: "graduation-cap", recipe: "workbook", defaultPages: 4,
    description: "Teacher lesson plans with objectives and activities.",
    structure: "Objectives, materials checklist, timed activity table, discussion questions, assessment rubric table." },
  { slug: "printable-wall-art", name: "Quote Prints", kind: "document", icon: "image", recipe: "invitation", defaultPages: 3,
    description: "Typographic quote posters and affirmation cards.",
    structure: "One large centered quote per page with attribution and a small decorative divider." },
  { slug: "budget-binder", name: "Budget Binder", kind: "document", icon: "wallet", recipe: "tracker", defaultPages: 6,
    description: "Printable budget pages, bill trackers and savings charts.",
    structure: "Cover, monthly budget table, bill payment tracker grid, savings tracker, debt list table, notes." },
  { slug: "wedding-planner", name: "Wedding Planner", kind: "document", icon: "heart", recipe: "planner", defaultPages: 8,
    description: "Timeline, vendor contacts, guest list and checklists.",
    structure: "Cover, 12-month timeline checklist, budget table, vendor contacts table, guest list table, day-of schedule." },
  { slug: "travel-planner", name: "Travel Planner", kind: "document", icon: "plane", recipe: "planner", defaultPages: 6,
    description: "Itineraries, packing lists and trip budgets.",
    structure: "Cover, trip overview table, day-by-day itinerary, packing checklist, budget table, notes." },
  { slug: "business-plan", name: "Business Plan", kind: "document", icon: "briefcase", recipe: "guide", defaultPages: 8,
    description: "One-page to full business plans with financial tables.",
    structure: "Cover, executive summary, problem/solution, market table, marketing plan, financial projection table, milestones checklist." },
  { slug: "social-media-planner", name: "Content Planner", kind: "document", icon: "megaphone", recipe: "planner", defaultPages: 5,
    description: "Social media calendars and content idea banks.",
    structure: "Cover, content pillars, monthly content calendar, weekly post planner table, hashtag bank, analytics tracker." },
  { slug: "kids-activity", name: "Kids Activity Pack", kind: "document", icon: "puzzle", recipe: "worksheet", defaultPages: 5,
    description: "Activity sheets, chore charts and reward trackers.",
    structure: "Cover, activity pages with questions and drawing space, chore chart tracker, reward tracker." },
  { slug: "course-companion", name: "Course Companion", kind: "document", icon: "presentation", recipe: "workbook", defaultPages: 8,
    description: "Note-taking companion for online courses.",
    structure: "Cover, course map table, per-module notes pages with key takeaways callouts and action items." },
  // ─── Spreadsheets ────────────────────────────────────────────────
  { slug: "budget-planner", name: "Budget Planner", kind: "spreadsheet", icon: "piggy-bank", blueprint: "budget",
    description: "Monthly budget with income, expenses, variance and charts." },
  { slug: "debt-payoff", name: "Debt Payoff Tracker", kind: "spreadsheet", icon: "trending-down", blueprint: "debt",
    description: "Snowball/avalanche payoff schedule with payoff dates." },
  { slug: "savings-tracker", name: "Savings Tracker", kind: "spreadsheet", icon: "target", blueprint: "savings",
    description: "Savings goals with progress bars and monthly deposits." },
  { slug: "business-dashboard", name: "Business Dashboard", kind: "spreadsheet", icon: "chart-column", blueprint: "dashboard",
    description: "Sales log, KPIs, monthly revenue and product mix charts." },
  { slug: "habit-sheet", name: "Habit Tracker Sheet", kind: "spreadsheet", icon: "calendar-check-2", blueprint: "habits",
    description: "Daily habit check-ins with streaks and completion rates." },
  { slug: "invoice", name: "Invoice & Expenses", kind: "spreadsheet", icon: "receipt", blueprint: "invoice",
    description: "Invoice generator with tax, discounts and payment status." },
];

export const DOCUMENT_CATEGORIES = CATEGORIES.filter((c) => c.kind === "document");
export const SPREADSHEET_CATEGORIES = CATEGORIES.filter((c) => c.kind === "spreadsheet");

export function getCategory(slug: string): CategoryDef | undefined {
  return CATEGORIES.find((c) => c.slug === slug);
}

export const NICHES = [
  "Personal finance", "Fitness & wellness", "Mindfulness", "Small business", "Parenting", "Education",
  "Productivity", "Weddings & events", "Travel", "Food & cooking", "Self-care", "Real estate",
  "Etsy sellers", "Content creators", "Students", "Faith", "Gardening", "Pets",
] as const;

export const AUDIENCES = ["Beginners", "Busy professionals", "Moms", "Students", "Entrepreneurs", "Teachers", "Seniors", "Teens"] as const;
