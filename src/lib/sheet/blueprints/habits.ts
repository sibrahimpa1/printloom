import { z } from "zod";
import { SheetBuilder, t, n, f, serial } from "../builder";
import { colName } from "../types";
import { type Blueprint, nextMonth, rng } from "./common";

const content = z.object({
  year: z.number().int(),
  month: z.number().int().min(1).max(12),
  habits: z.array(z.object({ name: z.string(), goalDays: z.number().int().min(1).max(31) })).min(2).max(12),
  prefilledDays: z.number().int().min(0).max(28).describe("How many example days to tick so the sheet shows progress"),
});
export type HabitContent = z.infer<typeof content>;
const CHECK = "✓";

export const habitBlueprint: Blueprint<HabitContent> = {
  id: "habits",
  name: "Habit tracker",
  contentSchema: content,
  guidance: "Write 5–8 specific, positive daily habits for the niche with a realistic monthly goal (days) for each, and set prefilledDays to 6–10.",
  demo() {
    const { year, month } = nextMonth();
    return {
      year, month, prefilledDays: 9,
      habits: [
        { name: "Drink 8 glasses of water", goalDays: 28 }, { name: "Move for 30 minutes", goalDays: 20 },
        { name: "Read 10 pages", goalDays: 25 }, { name: "No phone after 10pm", goalDays: 20 },
        { name: "Journal for 5 minutes", goalDays: 22 }, { name: "Eat a vegetable at every meal", goalDays: 25 },
      ],
    };
  },
  build(c, ctx) {
    const r = rng(c.habits.map((h) => h.name).join());
    const firstDay = 1; // column B
    const lastDay = firstDay + 30; // AF
    const doneCol = colName(lastDay + 1);
    const goalCol = colName(lastDay + 2);
    const rateCol = colName(lastDay + 3);
    const s = new SheetBuilder("Tracker", [30, ...Array(31).fill(4.2), 8, 8, 11], ctx.theme.primary);
    s.set("A1", t(ctx.title, "title")).merge(`A1:${rateCol}1`);
    s.row("A3", [t("Month", "label"), n(serial(c.year, c.month, 1), "date")]);
    s.merge("B3:F3");
    s.row("H3", [t("Days in month", "label")]);
    s.merge("H3:M3");
    s.set("N3", f("DAY(EOMONTH(B3,0))", "integer", "kpi"));
    s.merge("N3:P3");
    s.row("A5", [t("Habit", "header"), ...Array.from({ length: 31 }, (_, i) => n(i + 1, "integer", "header")), t("Done", "header"), t("Goal", "header"), t("Rate", "header")]);
    c.habits.forEach((h, i) => {
      const row = 6 + i;
      s.set(`A${row}`, t(h.name, "label"));
      for (let d = 0; d < 31; d++) {
        const tick = d < c.prefilledDays && r() < 0.78;
        s.set(`${colName(firstDay + d)}${row}`, { v: tick ? CHECK : null, s: "input", fmt: "text" });
      }
      s.set(`${doneCol}${row}`, f(`COUNTIF(B${row}:AF${row},"${CHECK}")`, "integer"));
      s.set(`${goalCol}${row}`, n(h.goalDays, "integer"));
      s.set(`${rateCol}${row}`, f(`IF(${goalCol}${row}>0,MIN(1,${doneCol}${row}/${goalCol}${row}),0)`, "percent"));
    });
    const last = 5 + c.habits.length;
    const tot = last + 1;
    s.row(`A${tot}`, [t("Daily score", "total")]);
    for (let d = 0; d < 31; d++) {
      const col = colName(firstDay + d);
      s.set(`${col}${tot}`, f(`COUNTIF(${col}6:${col}${last},"${CHECK}")`, "integer", "total"));
    }
    s.set(`${doneCol}${tot}`, f(`SUM(${doneCol}6:${doneCol}${last})`, "integer", "total"));
    s.set(`${goalCol}${tot}`, f(`SUM(${goalCol}6:${goalCol}${last})`, "integer", "total"));
    s.set(`${rateCol}${tot}`, f(`IF(${goalCol}${tot}>0,${doneCol}${tot}/${goalCol}${tot},0)`, "percent", "total"));
    s.set(`A${tot + 2}`, t(`Tick a day by choosing ${CHECK} from the drop-down. Rates and the chart update automatically.`, "note"));
    s.validations.push({ ref: `B6:AF${last}`, kind: "list", list: [CHECK], prompt: `Choose ${CHECK} when done` });
    s.validations.push({ ref: `${goalCol}6:${goalCol}${last}`, kind: "whole", min: 1, max: 31 });
    s.validations.push({ ref: "B3", kind: "date", prompt: "First day of the month you are tracking" });
    s.conditional.push({ ref: `B6:AF${last}`, kind: "equalsGreen", value: CHECK });
    s.conditional.push({ ref: `${rateCol}6:${rateCol}${last}`, kind: "dataBar" });
    s.charts.push({ type: "bar", title: "Goal completion by habit", categories: `A6:A${last}`, series: [{ name: "Rate", ref: `${rateCol}6:${rateCol}${last}` }], anchor: { col: 0, row: tot + 3, cols: 12, rows: 14 } });
    s.charts.push({ type: "line", title: "Daily score", categories: `B5:AF5`, series: [{ name: "Habits done", ref: `B${tot}:AF${tot}` }], anchor: { col: 12, row: tot + 3, cols: 24, rows: 14 } });
    s.freeze = { rows: 5, cols: 1 };
    return [s.build()];
  },
};
