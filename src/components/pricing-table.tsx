"use client";

import { useState } from "react";
import Link from "next/link";
import { PLANS, formatPrice, type Interval, type Plan, type PlanId } from "@/lib/billing/plans";
import { checkoutAction } from "@/app/app/billing/actions";

const IDS: PlanId[] = ["free", "creator", "pro"];
const yes = (v: boolean) => (v ? "Yes" : "No");
const ROWS: [string, (p: Plan) => string | number][] = [
  ["Credits a month", (p) => p.monthlyCredits],
  ["Pages per product", (p) => p.maxPages],
  ["PDF, Word, Excel", (p) => yes(p.exports)],
  ["Copies per run", (p) => p.maxCopies || "No"],
  ["Google Sheets", (p) => yes(p.googleSheets)],
  ["Premium templates", (p) => yes(p.premiumTemplates)],
  ["Commercial licence", (p) => yes(p.commercialLicense)],
];

export function PricingTable({ loggedIn, currentPlan }: { loggedIn: boolean; currentPlan?: PlanId }) {
  const [interval, setInterval] = useState<Interval>("year");
  const monthly = (p: Plan) => (interval === "year" ? Math.round(p.priceCents.year / 12) : p.priceCents.month);
  const action = (id: PlanId) => {
    if (id === "free") return loggedIn ? null : <Link className="btn btn-outline btn-sm max-sm:!px-2" href="/signup">Start free</Link>;
    if (id === currentPlan) return <Link className="btn btn-outline btn-sm max-sm:!px-2" href="/app/billing">Your plan</Link>;
    const look = `btn btn-sm max-sm:!px-2 ${id === "creator" ? "btn-primary" : "btn-outline"}`;
    if (!loggedIn) return <Link className={look} href="/signup?next=/pricing">Choose<span className="sr-only"> {PLANS[id].name}</span></Link>;
    return <form action={checkoutAction}><input type="hidden" name="plan" value={id} /><input type="hidden" name="interval" value={interval} /><button className={look}>Choose<span className="sr-only"> {PLANS[id].name}</span></button></form>;
  };
  return (
    <>
      <div className="seg mb-6" role="group" aria-label="Billing">
        <button type="button" aria-pressed={interval === "month"} onClick={() => setInterval("month")}>Monthly</button>
        <button type="button" aria-pressed={interval === "year"} onClick={() => setInterval("year")}>Yearly, 2 months free</button>
      </div>
      <table className="w-full table-fixed tabular-nums">
        <thead>
          <tr className="border-b-[1.5px] border-brand align-bottom">
            <td className="w-[31%]" />
            {IDS.map((id) => <th key={id} scope="col" className="px-2 pb-3 text-left font-normal sm:px-4"><span className="block font-semibold">{PLANS[id].name}</span><span className="block text-xl font-semibold sm:text-2xl">{formatPrice(monthly(PLANS[id]))}</span><span className="text-[13px] text-muted">a month</span></th>)}
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([label, get]) => <tr key={label} className="border-b border-line"><th scope="row" className="py-2.5 pr-2 text-left font-normal">{label}</th>{IDS.map((id) => <td key={id} className={`px-2 py-2.5 sm:px-4 ${get(PLANS[id]) === "No" ? "text-muted" : "font-semibold"}`}>{get(PLANS[id])}</td>)}</tr>)}
          <tr><td />{IDS.map((id) => <td key={id} className="px-2 pt-4 sm:px-4">{action(id)}</td>)}</tr>
        </tbody>
      </table>
    </>
  );
}
