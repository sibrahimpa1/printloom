import { z } from "zod";
import { SheetBuilder, t, n, f, serial } from "../builder";
import { type Blueprint } from "./common";

const content = z.object({
  goals: z.array(z.object({ name: z.string(), target: z.number(), monthsFromNow: z.number().int().min(1).max(120) })).min(1).max(8),
  deposits: z.array(z.object({ monthsAgo: z.number().int().min(0).max(24), goal: z.string(), amount: z.number(), note: z.string() })).max(40),
});
export type SavingsContent = z.infer<typeof content>;
const ROWS = 300;

function monthSerial(offset: number, day = 1) {
  const d = new Date();
  const dt = new Date(Date.UTC(d.getFullYear(), d.getMonth() + offset, day));
  return serial(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export const savingsBlueprint: Blueprint<SavingsContent> = {
  id: "savings",
  name: "Savings goal tracker",
  contentSchema: content,
  guidance:
    "Write 3–5 savings goals that fit the niche with realistic targets and timelines, and 8–20 past deposits (monthsAgo 0–8) whose goal exactly matches a goal name.",
  demo() {
    return {
      goals: [
        { name: "Emergency fund", target: 6000, monthsFromNow: 12 },
        { name: "Summer vacation", target: 2500, monthsFromNow: 7 },
        { name: "New laptop", target: 1400, monthsFromNow: 5 },
        { name: "Holiday gifts", target: 800, monthsFromNow: 9 },
      ],
      deposits: [
        { monthsAgo: 5, goal: "Emergency fund", amount: 400, note: "Paycheck" },
        { monthsAgo: 4, goal: "Emergency fund", amount: 400, note: "Paycheck" },
        { monthsAgo: 4, goal: "Summer vacation", amount: 250, note: "Bonus" },
        { monthsAgo: 3, goal: "Emergency fund", amount: 450, note: "Paycheck" },
        { monthsAgo: 3, goal: "New laptop", amount: 300, note: "Sold old phone" },
        { monthsAgo: 2, goal: "Emergency fund", amount: 450, note: "Paycheck" },
        { monthsAgo: 2, goal: "Summer vacation", amount: 300, note: "Side gig" },
        { monthsAgo: 1, goal: "New laptop", amount: 200, note: "Cash back" },
        { monthsAgo: 1, goal: "Holiday gifts", amount: 120, note: "Round-ups" },
        { monthsAgo: 0, goal: "Emergency fund", amount: 500, note: "Paycheck" },
        { monthsAgo: 0, goal: "Summer vacation", amount: 200, note: "Paycheck" },
      ],
    };
  },
  build(c, ctx) {
    const nG = c.goals.length;
    const s = 8;
    const e = s + nG - 1;
    const tot = e + 1;
    const g = new SheetBuilder("Goals", [24, 14, 14, 14, 14, 14, 16], ctx.theme.primary);
    g.set("A1", t(ctx.title, "title")).merge("A1:G1");
    g.set("A2", t(`Every deposit you log moves the progress bars · ${ctx.currency}`, "subtitle")).merge("A2:G2");
    g.row("A4", [t("Total saved", "kpiLabel"), t("Total target", "kpiLabel"), t("Overall progress", "kpiLabel")]);
    g.row("A5", [f(`C${tot}`, "currency", "kpi"), f(`B${tot}`, "currency", "kpi"), f(`IF(B5>0,A5/B5,0)`, "percent", "kpi")]);
    g.row(`A${s - 1}`, ["Goal", "Target", "Saved", "Remaining", "Progress", "Target date", "Needed / month"].map((h) => t(h, "header")));
    c.goals.forEach((x, i) => {
      const r = s + i;
      g.row(`A${r}`, [
        t(x.name, "label"),
        n(x.target, "currency"),
        f(`SUMIF(Deposits!$B$2:$B$${ROWS + 1},A${r},Deposits!$C$2:$C$${ROWS + 1})`, "currency"),
        f(`MAX(0,B${r}-C${r})`, "currency"),
        f(`IF(B${r}>0,MIN(1,C${r}/B${r}),0)`, "percent"),
        n(monthSerial(x.monthsFromNow, 28), "date"),
        f(`IF(D${r}<=0,0,D${r}/MAX(1,ROUNDUP((F${r}-TODAY())/30.44,0)))`, "currency"),
      ]);
    });
    g.row(`A${tot}`, [
      t("Total", "total"),
      f(`SUM(B${s}:B${e})`, "currency", "total"),
      f(`SUM(C${s}:C${e})`, "currency", "total"),
      f(`SUM(D${s}:D${e})`, "currency", "total"),
      f(`IF(B${tot}>0,C${tot}/B${tot},0)`, "percent", "total"),
      null,
      f(`SUM(G${s}:G${e})`, "currency", "total"),
    ]);
    g.validations.push({ ref: `B${s}:B${e}`, kind: "decimal", min: 0 });
    g.validations.push({ ref: `F${s}:F${e}`, kind: "date", prompt: "When do you want to reach this goal?" });
    g.conditional.push({ ref: `E${s}:E${e}`, kind: "dataBar" });
    g.charts.push({ type: "bar", title: "Saved vs target", categories: `A${s}:A${e}`, series: [{ name: "Target", ref: `B${s}:B${e}` }, { name: "Saved", ref: `C${s}:C${e}` }], anchor: { col: 8, row: 2, cols: 7, rows: 15 } });
    g.charts.push({ type: "doughnut", title: "Where your savings are", categories: `A${s}:A${e}`, series: [{ name: "Saved", ref: `C${s}:C${e}` }], anchor: { col: 8, row: 18, cols: 7, rows: 14 } });
    g.freeze = { rows: 2, cols: 0 };

    const d = new SheetBuilder("Deposits", [14, 24, 14, 30], ctx.theme.accent);
    d.row("A1", ["Date", "Goal", "Amount", "Note"].map((h) => t(h, "header")));
    c.deposits.forEach((x, i) => d.row(`A${i + 2}`, [n(monthSerial(-x.monthsAgo, 3 + (i % 20)), "date"), t(x.goal), n(x.amount, "currency"), t(x.note)]));
    d.validations.push({ ref: `A2:A${ROWS + 1}`, kind: "date" });
    d.validations.push({ ref: `B2:B${ROWS + 1}`, kind: "list", listRef: `Goals!$A$${s}:$A$${e}`, prompt: "Which goal is this deposit for?" });
    d.validations.push({ ref: `C2:C${ROWS + 1}`, kind: "decimal", min: 0 });
    d.freeze = { rows: 1, cols: 0 };
    return [g.build(), d.build()];
  },
};
