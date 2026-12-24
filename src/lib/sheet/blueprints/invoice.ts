import { z } from "zod";
import { SheetBuilder, t, n, f } from "../builder";
import { type Blueprint } from "./common";

const party = z.object({ name: z.string(), email: z.string(), address: z.string() });
const content = z.object({
  business: party,
  client: party,
  invoiceNumber: z.string(),
  paymentTermsDays: z.number().int().min(0).max(120),
  discountPercent: z.number().min(0).max(100),
  taxPercent: z.number().min(0).max(50),
  items: z.array(z.object({ description: z.string(), qty: z.number(), rate: z.number() })).min(1).max(12),
  notes: z.string(),
  log: z.array(z.object({ number: z.string(), client: z.string(), daysAgo: z.number().int().min(0).max(365), amount: z.number(), status: z.enum(["Paid", "Unpaid", "Overdue"]) })).max(30),
});
export type InvoiceContent = z.infer<typeof content>;
const ITEM_ROWS = 12;
const LOG_ROWS = 300;

export const invoiceBlueprint: Blueprint<InvoiceContent> = {
  id: "invoice",
  name: "Invoice & payment log",
  contentSchema: content,
  guidance:
    "Write a realistic invoice for a business in the niche: fictional business and client (use example.com emails), 3–6 line items with quantities and rates, sensible tax/discount, short payment notes, and 6–12 past invoices for the log.",
  demo({ niche }) {
    return {
      business: { name: "Northwind Studio", email: "hello@example.com", address: "12 Market Street, Springfield" },
      client: { name: "Bright Bakery Co.", email: "accounts@example.com", address: "88 Oak Avenue, Riverton" },
      invoiceNumber: "INV-1042",
      paymentTermsDays: 14,
      discountPercent: 5,
      taxPercent: 8.5,
      items: [
        { description: `${niche} strategy session`, qty: 2, rate: 120 },
        { description: "Printable planner design", qty: 1, rate: 450 },
        { description: "Etsy listing photos", qty: 6, rate: 25 },
        { description: "Revisions (hours)", qty: 3, rate: 60 },
      ],
      notes: "Thank you for your business! Bank transfer or card accepted.",
      log: [
        { number: "INV-1035", client: "Maple & Co.", daysAgo: 70, amount: 820, status: "Paid" },
        { number: "INV-1036", client: "Bright Bakery Co.", daysAgo: 61, amount: 455, status: "Paid" },
        { number: "INV-1037", client: "Sunset Yoga", daysAgo: 52, amount: 1200, status: "Paid" },
        { number: "INV-1038", client: "Riverside Dental", daysAgo: 40, amount: 640, status: "Overdue" },
        { number: "INV-1039", client: "Maple & Co.", daysAgo: 28, amount: 980, status: "Paid" },
        { number: "INV-1040", client: "Green Leaf Market", daysAgo: 15, amount: 375, status: "Unpaid" },
        { number: "INV-1041", client: "Sunset Yoga", daysAgo: 6, amount: 560, status: "Unpaid" },
      ],
    };
  },
  build(c, ctx) {
    const i = new SheetBuilder("Invoice", [34, 10, 13, 15, 13, 16], ctx.theme.primary);
    i.set("A1", t(c.business.name, "title"));
    i.set("A2", t(c.business.email, "note"));
    i.set("A3", t(c.business.address, "note"));
    i.set("E1", t("INVOICE", "title"));
    i.merge("E1:F1");
    i.row("E3", [t("Invoice #", "label"), t(c.invoiceNumber, "input")]);
    i.row("E4", [t("Date", "label"), f("TODAY()", "date", "input")]);
    i.row("E5", [t("Terms (days)", "label"), n(c.paymentTermsDays, "integer")]);
    i.row("E6", [t("Due", "label"), f("F4+F5", "date", "total")]);
    i.set("A5", t("Bill to", "section"));
    i.set("A6", t(c.client.name, "label"));
    i.set("A7", t(c.client.email, "note"));
    i.set("A8", t(c.client.address, "note"));

    const h = 10;
    const s = h + 1;
    const e = s + ITEM_ROWS - 1;
    i.row(`A${h}`, ["Description", "Qty", "Rate", "Amount"].map((x) => t(x, "header")));
    for (let k = 0; k < ITEM_ROWS; k++) {
      const r = s + k;
      const it = c.items[k];
      i.row(`A${r}`, [it ? t(it.description, "input") : { v: null, s: "input" }, it ? n(it.qty, "number") : { v: null, s: "input", fmt: "number" }, it ? n(it.rate, "currency") : { v: null, s: "input", fmt: "currency" }, f(`IF(B${r}="","",ROUND(B${r}*C${r},2))`, "currency")]);
    }
    const sub = e + 2;
    i.row(`C${sub}`, [t("Subtotal", "label"), f(`SUM(D${s}:D${e})`, "currency")]);
    i.row(`C${sub + 1}`, [t("Discount %", "label"), n(c.discountPercent / 100, "percent")]);
    i.row(`C${sub + 2}`, [t("Discount", "label"), f(`-ROUND(D${sub}*D${sub + 1},2)`, "currency")]);
    i.row(`C${sub + 3}`, [t("Tax %", "label"), n(c.taxPercent / 100, "percent")]);
    i.row(`C${sub + 4}`, [t("Tax", "label"), f(`ROUND((D${sub}+D${sub + 2})*D${sub + 3},2)`, "currency")]);
    i.row(`C${sub + 5}`, [t("Total due", "total"), f(`D${sub}+D${sub + 2}+D${sub + 4}`, "currency", "total")]);
    i.set(`A${sub}`, t("Notes", "section"));
    i.set(`A${sub + 1}`, t(c.notes, "note"));
    i.validations.push({ ref: `B${s}:B${e}`, kind: "decimal", min: 0 });
    i.validations.push({ ref: `C${s}:C${e}`, kind: "decimal", min: 0 });
    i.validations.push({ ref: `D${sub + 1}`, kind: "decimal", min: 0, max: 1 });
    i.validations.push({ ref: `D${sub + 3}`, kind: "decimal", min: 0, max: 1 });
    i.validations.push({ ref: "F5", kind: "whole", min: 0, max: 365 });

    const l = new SheetBuilder("Invoice Log", [14, 26, 13, 14, 12, 14, 3, 18, 15], ctx.theme.accent);
    l.row("A1", ["Invoice #", "Client", "Date", "Amount", "Status", "Days open"].map((x) => t(x, "header")));
    c.log.forEach((x, k) => {
      const r = k + 2;
      l.row(`A${r}`, [t(x.number), t(x.client), f(`TODAY()-${x.daysAgo}`, "date", "input"), n(x.amount, "currency"), t(x.status, "input")]);
    });
    for (let r = 2; r <= LOG_ROWS + 1; r++) l.set(`F${r}`, f(`IF(OR(C${r}="",E${r}="Paid"),"",TODAY()-C${r})`, "integer"));
    l.row("H1", [t("Status", "header"), t("Amount", "header")]);
    ["Paid", "Unpaid", "Overdue"].forEach((st, k) => l.row(`H${k + 2}`, [t(st, "label"), f(`SUMIF($E$2:$E$${LOG_ROWS + 1},H${k + 2},$D$2:$D$${LOG_ROWS + 1})`, "currency")]));
    l.row("H5", [t("Total billed", "total"), f("SUM(I2:I4)", "currency", "total")]);
    l.row("H6", [t("Collected", "kpiLabel"), f("IF(I5>0,I2/I5,0)", "percent", "kpi")]);
    l.validations.push({ ref: `E2:E${LOG_ROWS + 1}`, kind: "list", list: ["Paid", "Unpaid", "Overdue"], prompt: "Payment status" });
    l.validations.push({ ref: `C2:C${LOG_ROWS + 1}`, kind: "date" });
    l.validations.push({ ref: `D2:D${LOG_ROWS + 1}`, kind: "decimal", min: 0 });
    l.conditional.push({ ref: `E2:E${LOG_ROWS + 1}`, kind: "equalsGreen", value: "Paid" });
    l.charts.push({ type: "pie", title: "Billed by status", categories: "H2:H4", series: [{ name: "Amount", ref: "I2:I4" }], anchor: { col: 7, row: 7, cols: 5, rows: 14 } });
    l.freeze = { rows: 1, cols: 0 };
    return [i.build(), l.build()];
  },
};
