import { z } from "zod";
import { SheetBuilder, t, n, f, serial } from "../builder";
import { type Blueprint, nextMonth, rng } from "./common";

const content = z.object({
  year: z.number().int(),
  month: z.number().int().min(1).max(12),
  income: z.array(z.object({ name: z.string(), amount: z.number() })).min(1).max(6),
  categories: z.array(z.object({ name: z.string(), budget: z.number() })).min(3).max(12),
  transactions: z.array(z.object({ day: z.number().int().min(1).max(28), description: z.string(), category: z.string(), amount: z.number() })).max(40),
});
export type BudgetContent = z.infer<typeof content>;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const TX_ROWS = 200;

export const budgetBlueprint: Blueprint<BudgetContent> = {
  id: "budget",
  name: "Monthly budget planner",
  contentSchema: content,
  guidance:
    "Write a realistic monthly budget for the niche: 1–4 income sources, 6–10 expense categories with sensible budgets that fit within income, and 12–25 sample transactions whose category exactly matches one of the category names.",
  demo({ niche }) {
    const r = rng(niche);
    const { year, month } = nextMonth();
    const cats = [
      ["Housing", 1400], ["Groceries", 520], ["Transport", 260], ["Utilities", 210], ["Insurance", 180],
      ["Dining out", 160], ["Health & fitness", 90], ["Subscriptions", 45], ["Savings", 500], ["Fun money", 150],
    ] as const;
    const descs: Record<string, string[]> = {
      Housing: ["Rent"], Groceries: ["Weekly groceries", "Farmers market", "Costco run"], Transport: ["Fuel", "Transit pass"],
      Utilities: ["Electricity", "Internet", "Water"], Insurance: ["Car insurance"], "Dining out": ["Pizza night", "Coffee with friends", "Brunch"],
      "Health & fitness": ["Gym membership"], Subscriptions: ["Streaming", "Cloud storage"], Savings: ["Transfer to savings"], "Fun money": ["Concert tickets", "Books"],
    };
    const transactions: BudgetContent["transactions"] = [];
    for (const [cat, budget] of cats) {
      const list = descs[cat];
      const count = cat === "Groceries" ? 4 : cat === "Dining out" ? 3 : 1 + Math.floor(r() * 2);
      for (let i = 0; i < count; i++) {
        const share = count === 1 ? 0.85 + r() * 0.3 : (0.7 + r() * 0.6) / count;
        transactions.push({ day: 1 + Math.floor(r() * 27), description: list[i % list.length], category: cat, amount: Math.round(budget * share * 100) / 100 });
      }
    }
    transactions.sort((a, b) => a.day - b.day);
    return {
      year, month,
      income: [{ name: "Salary", amount: 4200 }, { name: `${niche} side income`, amount: 650 }],
      categories: cats.map(([name, budget]) => ({ name, budget })),
      transactions,
    };
  },
  build(c, ctx) {
    const nI = c.income.length;
    const nC = c.categories.length;
    const b = new SheetBuilder("Budget", [26, 15, 15, 15, 13, 3, 3], ctx.theme.primary);
    b.set("A1", t(ctx.title, "title")).merge("A1:E1");
    b.set("A2", t(`${MONTHS[c.month - 1]} ${c.year} · amounts in ${ctx.currency}`, "subtitle")).merge("A2:E2");

    const incStart = 9;
    const incEnd = incStart + nI - 1;
    const incTotal = incEnd + 1;
    const expHeader = incTotal + 3;
    const expStart = expHeader + 1;
    const expEnd = expStart + nC - 1;
    const expTotal = expEnd + 1;

    // KPI strip
    b.row("A4", [t("Income", "kpiLabel"), t("Spent", "kpiLabel"), t("Left to spend", "kpiLabel"), t("Savings rate", "kpiLabel")]);
    b.row("A5", [
      f(`B${incTotal}`, "currency", "kpi"),
      f(`C${expTotal}`, "currency", "kpi"),
      f(`A5-B5`, "currency", "kpi"),
      f(`IF(A5>0,C5/A5,0)`, "percent", "kpi"),
    ]);

    b.set(`A${incStart - 2}`, t("Income", "section"));
    b.row(`A${incStart - 1}`, [t("Source", "header"), t("Amount", "header")]);
    c.income.forEach((inc, i) => b.row(`A${incStart + i}`, [t(inc.name, "label"), n(inc.amount, "currency")]));
    b.row(`A${incTotal}`, [t("Total income", "total"), f(`SUM(B${incStart}:B${incEnd})`, "currency", "total")]);

    b.set(`A${expHeader - 1}`, t("Expenses", "section"));
    b.row(`A${expHeader}`, [t("Category", "header"), t("Budget", "header"), t("Actual", "header"), t("Difference", "header"), t("% used", "header")]);
    c.categories.forEach((cat, i) => {
      const r = expStart + i;
      b.row(`A${r}`, [
        t(cat.name, "label"),
        n(cat.budget, "currency"),
        f(`SUMIF(Transactions!$C$2:$C$${TX_ROWS + 1},A${r},Transactions!$D$2:$D$${TX_ROWS + 1})`, "currency"),
        f(`B${r}-C${r}`, "currency"),
        f(`IF(B${r}>0,C${r}/B${r},0)`, "percent"),
      ]);
    });
    b.row(`A${expTotal}`, [
      t("Total expenses", "total"),
      f(`SUM(B${expStart}:B${expEnd})`, "currency", "total"),
      f(`SUM(C${expStart}:C${expEnd})`, "currency", "total"),
      f(`B${expTotal}-C${expTotal}`, "currency", "total"),
      f(`IF(B${expTotal}>0,C${expTotal}/B${expTotal},0)`, "percent", "total"),
    ]);
    b.set(`A${expTotal + 2}`, t("Tip: log every purchase on the Transactions sheet — actuals update automatically.", "note"));

    b.validations.push({ ref: `B${incStart}:B${incEnd}`, kind: "decimal", min: 0, prompt: "Enter a positive amount" });
    b.validations.push({ ref: `B${expStart}:B${expEnd}`, kind: "decimal", min: 0, prompt: "Monthly budget for this category" });
    b.conditional.push({ ref: `D${expStart}:D${expTotal}`, kind: "negativeRed" });
    b.conditional.push({ ref: `E${expStart}:E${expEnd}`, kind: "dataBar" });
    b.conditional.push({ ref: `E${expStart}:E${expEnd}`, kind: "overBudget" });
    b.charts.push({ type: "doughnut", title: "Spending by category", categories: `A${expStart}:A${expEnd}`, series: [{ name: "Actual", ref: `C${expStart}:C${expEnd}` }], anchor: { col: 6, row: 2, cols: 7, rows: 15 } });
    b.charts.push({ type: "column", title: "Budget vs actual", categories: `A${expStart}:A${expEnd}`, series: [{ name: "Budget", ref: `B${expStart}:B${expEnd}` }, { name: "Actual", ref: `C${expStart}:C${expEnd}` }], anchor: { col: 6, row: 18, cols: 7, rows: 15 } });
    b.freeze = { rows: 2, cols: 0 };

    const tx = new SheetBuilder("Transactions", [14, 32, 22, 14], ctx.theme.accent);
    tx.row("A1", [t("Date", "header"), t("Description", "header"), t("Category", "header"), t("Amount", "header")]);
    c.transactions.forEach((x, i) => {
      tx.row(`A${i + 2}`, [n(serial(c.year, c.month, x.day), "date"), t(x.description), t(x.category), n(x.amount, "currency")]);
    });
    tx.validations.push({ ref: `A2:A${TX_ROWS + 1}`, kind: "date", prompt: "Date of the purchase" });
    tx.validations.push({ ref: `C2:C${TX_ROWS + 1}`, kind: "list", listRef: `Budget!$A$${expStart}:$A$${expEnd}`, prompt: "Pick a budget category" });
    tx.validations.push({ ref: `D2:D${TX_ROWS + 1}`, kind: "decimal", min: 0 });
    tx.freeze = { rows: 1, cols: 0 };
    return [b.build(), tx.build()];
  },
};
