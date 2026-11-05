import { z } from "zod";
import { SheetBuilder, t, n, f } from "../builder";
import { type Blueprint } from "./common";

const content = z.object({
  strategy: z.enum(["avalanche", "snowball"]),
  extraPayment: z.number(),
  debts: z.array(z.object({ name: z.string(), balance: z.number(), apr: z.number().describe("Annual rate in percent, e.g. 19.99"), minPayment: z.number() })).min(1).max(8),
});
export type DebtContent = z.infer<typeof content>;
const MONTHS = 72;

export const debtBlueprint: Blueprint<DebtContent> = {
  id: "debt",
  name: "Debt payoff tracker",
  contentSchema: content,
  guidance:
    "Write 3–6 realistic debts for the niche (credit cards, car loan, student loan…) with balances, APR in percent and minimum payments that cover at least the monthly interest, plus a realistic extra monthly payment.",
  demo() {
    return {
      strategy: "avalanche",
      extraPayment: 250,
      debts: [
        { name: "Visa credit card", balance: 4200, apr: 22.9, minPayment: 120 },
        { name: "Store card", balance: 950, apr: 26.5, minPayment: 35 },
        { name: "Car loan", balance: 11800, apr: 6.4, minPayment: 310 },
        { name: "Student loan", balance: 18500, apr: 4.8, minPayment: 210 },
      ],
    };
  },
  build(c, ctx) {
    const nD = c.debts.length;
    const s = 7; // first debt row
    const e = s + nD - 1;
    const tot = e + 1;
    const d = new SheetBuilder("Debts", [24, 14, 10, 14, 15, 13, 15, 10], ctx.theme.primary);
    d.set("A1", t(ctx.title, "title")).merge("A1:H1");
    d.set("A2", t(`${c.strategy === "avalanche" ? "Avalanche (highest APR first)" : "Snowball (smallest balance first)"} · amounts in ${ctx.currency}`, "subtitle")).merge("A2:H2");

    d.row("A3", [t("Extra payment / month", "label"), n(c.extraPayment, "currency")]);
    d.row("A4", [t("Total monthly payment", "label"), f(`D${tot}+B3`, "currency", "total")]);
    d.row("D3", [t("Debt-free in (months)", "kpiLabel"), null, f(`'Payoff Plan'!H2`, "integer", "kpi")]);
    d.row("D4", [t("Total interest paid", "kpiLabel"), null, f(`'Payoff Plan'!H3`, "currency", "kpi")]);

    d.row(`A${s - 1}`, ["Debt", "Balance", "APR", "Min payment", "Interest / month", "Months (min only)", "Interest (min only)", "Priority"].map((h) => t(h, "header")));
    c.debts.forEach((x, i) => {
      const r = s + i;
      const priority = c.strategy === "avalanche" ? `COUNTIF($C$${s}:$C$${e},">"&C${r})+1` : `COUNTIF($B$${s}:$B$${e},"<"&B${r})+1`;
      d.row(`A${r}`, [
        t(x.name, "label"),
        n(x.balance, "currency"),
        n(Math.round(x.apr * 100) / 10000, "percent"),
        n(x.minPayment, "currency"),
        f(`B${r}*C${r}/12`, "currency"),
        f(`IF(D${r}<=E${r},"Never",ROUNDUP(NPER(C${r}/12,-D${r},B${r}),0))`, "integer"),
        f(`IF(D${r}<=E${r},"",MAX(0,F${r}*D${r}-B${r}))`, "currency"),
        f(priority, "integer"),
      ]);
    });
    d.row(`A${tot}`, [
      t("Total", "total"),
      f(`SUM(B${s}:B${e})`, "currency", "total"),
      f(`IF(B${tot}>0,SUMPRODUCT(B${s}:B${e},C${s}:C${e})/B${tot},0)`, "percent", "total"),
      f(`SUM(D${s}:D${e})`, "currency", "total"),
      f(`SUM(E${s}:E${e})`, "currency", "total"),
    ]);
    d.set(`A${tot + 2}`, t("Pay the minimum on every debt, then put the extra payment on Priority 1. When it is paid off, roll its payment into Priority 2.", "note"));
    d.validations.push({ ref: `B${s}:B${e}`, kind: "decimal", min: 0 });
    d.validations.push({ ref: `C${s}:C${e}`, kind: "decimal", min: 0, max: 1, prompt: "Annual rate, e.g. 19.99%" });
    d.validations.push({ ref: `D${s}:D${e}`, kind: "decimal", min: 0 });
    d.validations.push({ ref: "B3", kind: "decimal", min: 0, prompt: "Extra you can pay on top of the minimums" });
    d.conditional.push({ ref: `H${s}:H${e}`, kind: "equalsGreen", value: "1" });
    d.charts.push({ type: "bar", title: "Balance by debt", categories: `A${s}:A${e}`, series: [{ name: "Balance", ref: `B${s}:B${e}` }], anchor: { col: 9, row: 2, cols: 7, rows: 14 } });
    d.freeze = { rows: s - 1, cols: 1 };

    // Aggregate payoff schedule using the balance-weighted APR.
    const p = new SheetBuilder("Payoff Plan", [9, 16, 13, 14, 16, 3, 22, 14], ctx.theme.accent);
    p.row("A1", ["Month", "Start balance", "Interest", "Payment", "End balance"].map((h) => t(h, "header")));
    for (let m = 1; m <= MONTHS; m++) {
      const r = m + 1;
      p.row(`A${r}`, [
        n(m, "integer", "label"),
        m === 1 ? f(`Debts!B${tot}`, "currency") : f(`E${r - 1}`, "currency"),
        f(`B${r}*Debts!$C$${tot}/12`, "currency"),
        f(`MIN(B${r}+C${r},Debts!$B$4)`, "currency"),
        f(`MAX(0,B${r}+C${r}-D${r})`, "currency"),
      ]);
    }
    p.row("G2", [t("Months to debt-free", "kpiLabel"), f(`IF(E${MONTHS + 1}>0,"${MONTHS}+",COUNTIF(E2:E${MONTHS + 1},">0.005")+1)`, "integer", "kpi")]);
    p.row("G3", [t("Total interest", "kpiLabel"), f(`SUM(C2:C${MONTHS + 1})`, "currency", "kpi")]);
    p.row("G4", [t("Total paid", "kpiLabel"), f(`SUM(D2:D${MONTHS + 1})`, "currency", "kpi")]);
    p.charts.push({ type: "line", title: "Remaining balance", categories: `A2:A${MONTHS + 1}`, series: [{ name: "End balance", ref: `E2:E${MONTHS + 1}` }], anchor: { col: 6, row: 5, cols: 8, rows: 16 } });
    p.freeze = { rows: 1, cols: 0 };
    return [d.build(), p.build()];
  },
};
