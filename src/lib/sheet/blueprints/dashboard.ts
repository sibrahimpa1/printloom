import { z } from "zod";
import { SheetBuilder, t, n, f, serial } from "../builder";
import { type Blueprint, rng } from "./common";

const content = z.object({
  year: z.number().int(),
  products: z.array(z.object({ name: z.string(), price: z.number(), cost: z.number() })).min(2).max(8),
  channels: z.array(z.string()).min(1).max(5),
  sales: z.array(z.object({ month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(28), product: z.string(), channel: z.string(), units: z.number().int().min(1) })).max(120),
});
export type DashboardContent = z.infer<typeof content>;
const ROWS = 400;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const dashboardBlueprint: Blueprint<DashboardContent> = {
  id: "dashboard",
  name: "Business dashboard",
  contentSchema: content,
  guidance:
    "Write 3–6 products the niche business sells with price and unit cost, 2–4 sales channels, and 40–90 sales spread over all 12 months of the year whose product/channel exactly match the names given.",
  demo({ niche }) {
    const r = rng(`dash-${niche}`);
    const year = new Date().getFullYear();
    const products = [
      { name: "Starter Planner", price: 12, cost: 2.5 },
      { name: "Budget Bundle", price: 24, cost: 4 },
      { name: "Wedding Kit", price: 39, cost: 6 },
      { name: "Kids Pack", price: 9, cost: 1.5 },
    ];
    const channels = ["Etsy", "Shopify", "Wholesale"];
    const sales: DashboardContent["sales"] = [];
    for (let m = 1; m <= 12; m++) {
      const count = 4 + Math.floor(r() * 4) + Math.floor(m / 3);
      for (let i = 0; i < count; i++) {
        sales.push({ month: m, day: 1 + Math.floor(r() * 28), product: products[Math.floor(r() * products.length)].name, channel: channels[Math.floor(r() * (r() > 0.85 ? 3 : 2))], units: 1 + Math.floor(r() * 6) });
      }
    }
    sales.sort((a, b) => a.month - b.month || a.day - b.day);
    return { year, products, channels, sales: sales.slice(0, 120) };
  },
  build(c, ctx) {
    const nP = c.products.length;
    const pEnd = nP + 1;
    const range = (col: string) => `Sales!$${col}$2:$${col}$${ROWS + 1}`;

    // Products
    const p = new SheetBuilder("Products", [24, 12, 12, 11, 12, 15, 15], ctx.theme.accent);
    p.row("A1", ["Product", "Price", "Unit cost", "Margin", "Units sold", "Revenue", "Profit"].map((h) => t(h, "header")));
    c.products.forEach((x, i) => {
      const r = i + 2;
      p.row(`A${r}`, [
        t(x.name, "label"), n(x.price, "currency"), n(x.cost, "currency"),
        f(`IF(B${r}>0,(B${r}-C${r})/B${r},0)`, "percent"),
        f(`SUMIF(${range("C")},A${r},${range("E")})`, "integer"),
        f(`SUMIF(${range("C")},A${r},${range("G")})`, "currency"),
        f(`SUMIF(${range("C")},A${r},${range("H")})`, "currency"),
      ]);
    });
    p.validations.push({ ref: `B2:C${pEnd}`, kind: "decimal", min: 0 });
    p.conditional.push({ ref: `D2:D${pEnd}`, kind: "dataBar" });
    p.freeze = { rows: 1, cols: 1 };

    // Sales log — formulas are pre-filled for ROWS rows so new orders just need inputs.
    const s = new SheetBuilder("Sales", [13, 10, 22, 14, 8, 12, 13, 13], ctx.theme.accent);
    s.row("A1", ["Date", "Order #", "Product", "Channel", "Units", "Unit price", "Revenue", "Profit"].map((h) => t(h, "header")));
    c.sales.forEach((x, i) => {
      const r = i + 2;
      s.row(`A${r}`, [n(serial(c.year, x.month, x.day), "date"), t(`#${1001 + i}`), t(x.product), t(x.channel), n(x.units, "integer")]);
    });
    for (let r = 2; r <= ROWS + 1; r++) {
      const lookup = (col: string) => `INDEX(Products!$${col}$2:$${col}$${pEnd},MATCH(C${r},Products!$A$2:$A$${pEnd},0))`;
      s.set(`F${r}`, f(`IF(C${r}="","",IFERROR(${lookup("B")},0))`, "currency"));
      s.set(`G${r}`, f(`IF(C${r}="","",E${r}*F${r})`, "currency"));
      s.set(`H${r}`, f(`IF(C${r}="","",E${r}*(F${r}-IFERROR(${lookup("C")},0)))`, "currency"));
    }
    s.validations.push({ ref: `A2:A${ROWS + 1}`, kind: "date" });
    s.validations.push({ ref: `C2:C${ROWS + 1}`, kind: "list", listRef: `Products!$A$2:$A$${pEnd}`, prompt: "Pick a product" });
    s.validations.push({ ref: `D2:D${ROWS + 1}`, kind: "list", list: c.channels, prompt: "Sales channel" });
    s.validations.push({ ref: `E2:E${ROWS + 1}`, kind: "whole", min: 1 });
    s.freeze = { rows: 1, cols: 0 };

    // Dashboard
    const d = new SheetBuilder("Dashboard", [16, 16, 16, 16, 16, 16, 3], ctx.theme.primary);
    d.set("A1", t(ctx.title, "title")).merge("A1:F1");
    d.row("A2", [t("Year", "label"), n(c.year, "plain"), t(`All figures in ${ctx.currency} · updates from the Sales sheet`, "subtitle")]);
    d.merge("C2:F2");
    d.row("A4", ["Revenue", "Profit", "Orders", "Units", "Avg order", "Margin"].map((h) => t(h, "kpiLabel")));
    d.row("A5", [
      f(`SUM(${range("G")})`, "currency", "kpi"),
      f(`SUM(${range("H")})`, "currency", "kpi"),
      f(`COUNTA(${range("C")})`, "integer", "kpi"),
      f(`SUM(${range("E")})`, "integer", "kpi"),
      f(`IF(C5>0,A5/C5,0)`, "currency", "kpi"),
      f(`IF(A5>0,B5/A5,0)`, "percent", "kpi"),
    ]);
    d.row("A7", ["Month", "Revenue", "Profit", "Orders"].map((h) => t(h, "header")));
    MONTHS.forEach((m, i) => {
      const r = 8 + i;
      const from = `">="&DATE($B$2,${i + 1},1)`;
      const to = `"<"&DATE($B$2,${i + 2},1)`;
      d.row(`A${r}`, [
        t(m, "label"),
        f(`SUMIFS(${range("G")},${range("A")},${from},${range("A")},${to})`, "currency"),
        f(`SUMIFS(${range("H")},${range("A")},${from},${range("A")},${to})`, "currency"),
        f(`COUNTIFS(${range("A")},${from},${range("A")},${to})`, "integer"),
      ]);
    });
    d.row("A20", [t("Total", "total"), f("SUM(B8:B19)", "currency", "total"), f("SUM(C8:C19)", "currency", "total"), f("SUM(D8:D19)", "integer", "total")]);

    d.row("A23", ["Product", "Revenue"].map((h) => t(h, "header")));
    c.products.forEach((_, i) => d.row(`A${24 + i}`, [f(`Products!A${i + 2}`, "text", "label"), f(`Products!F${i + 2}`, "currency")]));
    const chStart = 24;
    d.row(`D23`, ["Channel", "Revenue"].map((h) => t(h, "header")));
    c.channels.forEach((ch, i) => d.row(`D${chStart + i}`, [t(ch, "label"), f(`SUMIF(${range("D")},D${chStart + i},${range("G")})`, "currency")]));

    d.validations.push({ ref: "B2", kind: "whole", min: 2000, max: 2100, prompt: "Which year should the dashboard show?" });
    d.charts.push({ type: "column", title: "Monthly revenue & profit", categories: "A8:A19", series: [{ name: "Revenue", ref: "B8:B19" }, { name: "Profit", ref: "C8:C19" }], anchor: { col: 7, row: 2, cols: 9, rows: 16 } });
    d.charts.push({ type: "pie", title: "Revenue by product", categories: `A24:A${23 + nP}`, series: [{ name: "Revenue", ref: `B24:B${23 + nP}` }], anchor: { col: 7, row: 19, cols: 5, rows: 14 } });
    d.charts.push({ type: "bar", title: "Revenue by channel", categories: `D${chStart}:D${chStart + c.channels.length - 1}`, series: [{ name: "Revenue", ref: `E${chStart}:E${chStart + c.channels.length - 1}` }], anchor: { col: 12, row: 19, cols: 5, rows: 14 } });
    d.freeze = { rows: 2, cols: 0 };
    return [d.build(), s.build(), p.build()];
  },
};
