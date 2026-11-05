import type { AiDoc, AiBlock, GenerateParams } from "./schemas";
import { getCategory } from "../catalog";

/**
 * Offline generator used when ANTHROPIC_API_KEY is not set (and for seeding the
 * template library). It follows the same per-category structure Claude is asked
 * for, so every layout, export and editor feature works without a key.
 */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const SHORT = ["M", "T", "W", "T", "F", "S", "S"];

type Page = AiDoc["pages"][number];
const page = (layout: Page["layout"], ...blocks: AiBlock[]): Page => ({ layout, blocks });
const h = (text: string, level = 1): AiBlock => ({ type: "heading", text, level });
const p = (text: string): AiBlock => ({ type: "paragraph", text });
const ul = (...items: string[]): AiBlock => ({ type: "list", items, ordered: false });
const ol = (...items: string[]): AiBlock => ({ type: "list", items, ordered: true });
const check = (...items: string[]): AiBlock => ({ type: "checklist", items });
const tip = (title: string, text: string, tone: "info" | "tip" | "warning" = "tip"): AiBlock => ({ type: "callout", title, text, tone });
const quote = (text: string, attribution: string): AiBlock => ({ type: "quote", text, attribution });
const lines = (count: number, label = ""): AiBlock => ({ type: "lines", count, label });
const ask = (question: string, n = 3): AiBlock => ({ type: "prompt", question, lines: n });
const table = (columns: string[], rows: string[][]): AiBlock => ({ type: "table", columns, rows });
const tracker = (title: string, rows: string[], columns: string[]): AiBlock => ({ type: "tracker", title, rows, columns });
const divider: AiBlock = { type: "divider" };
const blankRows = (cols: number, n: number) => Array.from({ length: n }, () => Array(cols).fill(""));

function cover(title: string, subtitle: string, kicker: string): Page {
  return page("cover", { type: "paragraph", text: kicker.toUpperCase() }, h(title, 1), divider, p(subtitle));
}

function nextMonths(n: number) {
  const d = new Date();
  return Array.from({ length: n }, (_, i) => {
    const m = d.getMonth() + 1 + i;
    return { year: d.getFullYear() + Math.floor(m / 12), month: (m % 12) + 1 };
  });
}

export function demoDocument(params: GenerateParams): AiDoc {
  const cat = getCategory(params.category);
  const topic = params.topic.trim() || cat?.name || "Your product";
  const niche = params.niche || "everyday life";
  const audience = (params.audience || "busy people").toLowerCase();
  const n = Math.max(1, params.pages);
  const subtitle = `A ${cat?.name.toLowerCase() ?? "printable"} for ${audience} who want results in ${niche.toLowerCase()}`;
  const pages: Page[] = [];
  const recipe = cat?.recipe ?? "guide";

  if (recipe !== "invitation" && recipe !== "calendar") pages.push(cover(topic, subtitle, niche));

  switch (recipe) {
    case "ebook": {
      const chapters = ["Why this matters", "Getting started the simple way", "Building a routine that sticks", "Avoiding the common mistakes", "Leveling up", "Keeping momentum", "Your next 30 days", "Tools & resources"];
      pages.push(page("standard", h("Contents"), ol(...chapters.slice(0, Math.max(3, n - 2))), quote("Small steps, repeated daily, build extraordinary results.", "Printloom")));
      for (let i = 0; pages.length < n; i++) {
        const c = chapters[i % chapters.length];
        pages.push(page("standard",
          h(`Chapter ${i + 1}`, 3), h(c, 1),
          p(`When it comes to **${topic.toLowerCase()}**, most ${audience} don't fail for lack of motivation — they fail because the plan is too complicated. This chapter keeps it practical: a few clear ideas you can use today.`),
          h("Key ideas", 2),
          ul("Start smaller than you think you need to.", "Make the next step obvious and easy.", "Track progress where you can see it.", "Review weekly and adjust, don't restart."),
          tip("Try this today", `Pick one action from this chapter and schedule it for tomorrow morning. Write it down on the notes page.`),
          p(`By the end of this chapter you will have a simple system for ${niche.toLowerCase()} that fits your real life — not an idealised one.`),
        ));
      }
      break;
    }
    case "planner": {
      pages.push(page("standard", h("My goals"), p("Write the three goals that would make the biggest difference this season."), table(["Goal", "Why it matters", "First step"], blankRows(3, 3)), ask("What will I stop doing to make room for these goals?", 3)));
      const [m] = nextMonths(1);
      if (pages.length < n) pages.push(page("standard", { type: "calendar", year: m.year, month: m.month, note: `Plan the big rocks for ${topic.toLowerCase()} first.` }));
      while (pages.length < n - 1) {
        pages.push(page("standard", h("Weekly planner"), table(["Day", "Top priority", "Tasks", "Notes"], DAYS.map((d) => [d, "", "", ""])), tracker("Habits this week", ["Plan tomorrow", "Move my body", "Read 10 pages"], SHORT)));
        if (pages.length < n - 1) pages.push(page("standard", h("Daily page"), table(["Time", "Plan"], ["7:00", "8:00", "9:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00"].map((t) => [t, ""])), check("Top task #1", "Top task #2", "Top task #3"), lines(3, "Notes")));
      }
      pages.push(page("standard", h("Notes & reflections"), ask("What went well this month?", 4), ask("What will I do differently next month?", 4), lines(6)));
      break;
    }
    case "workbook":
    case "worksheet": {
      pages.push(page("standard", h("How to use this " + (recipe === "workbook" ? "workbook" : "worksheet")), p(`Work through one section at a time. There are no wrong answers — the goal is clarity about ${topic.toLowerCase()}.`), tip("Tip", "Use a pencil so you can revisit your answers later.", "info"), check("Find a quiet 20 minutes", "Read the short lesson", "Answer every prompt honestly", "Choose one action")));
      for (let i = 1; pages.length < n; i++) {
        pages.push(page("standard",
          h(`Section ${i}`, 3), h(["Where you are now", "Where you want to be", "What's in the way", "Your action plan", "Reflection"][(i - 1) % 5], 1),
          p(`Take a moment to think about ${niche.toLowerCase()} in your own life. Answer the questions below in as much detail as you can.`),
          ask("What does success look like for you in 90 days?", 3),
          ask("What is one obstacle you can remove this week?", 3),
          table(["Action", "By when", "Done?"], blankRows(3, 3)),
        ));
      }
      break;
    }
    case "calendar": {
      pages.push(cover(topic, `${niche} calendar`, String(nextMonths(1)[0].year)));
      for (const m of nextMonths(Math.max(1, n - 1))) {
        pages.push(page("standard", { type: "calendar", year: m.year, month: m.month, note: `${MONTHS[m.month - 1]} focus: one small ${niche.toLowerCase()} win each week.` }));
      }
      break;
    }
    case "invitation": {
      for (let i = 0; i < n; i++) {
        pages.push(page("centered",
          { type: "paragraph", text: "TOGETHER WITH THEIR FAMILIES" },
          h(topic, 1),
          p("request the pleasure of your company"),
          divider,
          h("Saturday, the fourteenth of June", 2),
          p("at four o'clock in the afternoon\nThe Garden Pavilion · 21 Rose Lane"),
          p("Dinner & dancing to follow"),
          divider,
          p("Kindly RSVP by May 1st"),
        ));
      }
      break;
    }
    case "journal": {
      pages.push(page("standard", h("My intention"), ask("Why did I start this journal?", 4), ask("How do I want to feel in 30 days?", 4), quote("Fill your paper with the breathings of your heart.", "William Wordsworth")));
      for (let i = 1; pages.length < n; i++) {
        pages.push(page("standard", h(`Day ${i}`, 2), ask(["What am I grateful for today?", "What is one thing I learned?", "What drained my energy, and what restored it?", "What would make tomorrow great?"][i % 4], 5), h("Three good things", 3), ol("", "", ""), lines(5, "Free writing")));
      }
      break;
    }
    case "tracker": {
      const habits = ["Drink water", "Move 30 min", "Read", "No sugar", "Sleep by 11", "Journal", "Tidy 10 min"];
      while (pages.length < n) {
        pages.push(page("standard", h(pages.length % 2 ? "Habit tracker" : "Monthly tracker"), p(`Colour in each circle when you complete a habit related to ${niche.toLowerCase()}.`), tracker("Days 1–16", habits, Array.from({ length: 16 }, (_, i) => String(i + 1))), tracker("Days 17–31", habits, Array.from({ length: 15 }, (_, i) => String(i + 17))), ask("What helped me stay consistent?", 2)));
      }
      break;
    }
    case "checklist": {
      const groups = [["Before you start", ["Set a clear goal", "Gather what you need", "Block time in your calendar", "Tell someone your plan"]], ["During", ["Follow the steps in order", "Take notes as you go", "Check progress halfway", "Ask for help early"]], ["After", ["Review what worked", "Celebrate the win", "Plan the next step", "Share what you learned"]]] as const;
      for (let i = 0; pages.length < n; i++) {
        const [g, items] = groups[i % groups.length];
        pages.push(page("standard", h(g), p(`A practical ${topic.toLowerCase()} checklist for ${audience}.`), check(...items), check("Custom item", "Custom item"), lines(5, "Notes")));
      }
      break;
    }
    case "recipe": {
      const recipes = ["Overnight oats", "Sheet-pan chicken & veggies", "Lentil soup", "Greek yogurt bowl", "Veggie stir-fry", "Banana bread", "Chili", "Pesto pasta"];
      pages.push(page("standard", h("Recipes"), ol(...recipes.slice(0, Math.max(3, n - 2)))));
      for (let i = 0; pages.length < n; i++) {
        pages.push(page("two-column", h(recipes[i % recipes.length], 1), p("A simple, budget-friendly favourite that's ready in under 30 minutes."), table(["Serves", "Prep", "Cook"], [["4", "10 min", "20 min"]]), h("Ingredients", 3), ul("2 cups main ingredient", "1 tbsp olive oil", "1 onion, diced", "2 cloves garlic", "Salt & pepper to taste"), h("Method", 3), ol("Prep all ingredients.", "Heat the oil and cook the onion until soft.", "Add the rest and simmer until done.", "Season, serve and enjoy."), tip("Make it ahead", "Keeps 4 days in the fridge — perfect for meal prep.")));
      }
      break;
    }
    default: {
      // guide
      pages.push(page("standard", h("Overview"), p(`This guide walks ${audience} through ${topic.toLowerCase()} step by step.`), check("Read each step fully before starting", "Do one step per day", "Tick it off when done")));
      for (let i = 1; pages.length < n - 1; i++) {
        pages.push(page("standard", h(`Step ${i}`, 3), h(["Set your foundation", "Make a simple plan", "Take the first action", "Track & adjust", "Make it a habit"][(i - 1) % 5], 1), p(`Here's exactly what to do and why it matters for ${niche.toLowerCase()}.`), ol("Decide what done looks like.", "Break it into three small tasks.", "Schedule the first task.", "Review at the end of the week."), tip("Pro tip", "Keep it visible — put this page somewhere you'll see daily."), tip("Watch out", "Don't try to change everything at once.", "warning")));
      }
      pages.push(page("standard", h("Resources"), table(["Resource", "What it's for", "Link / notes"], [["Weekly review", "Stay on track", ""], ["Accountability buddy", "Motivation", ""], ["Progress log", "See your wins", ""]]), lines(6, "Notes")));
    }
  }
  return { title: topic, subtitle, pages: pages.slice(0, Math.max(n, 1)) };
}
