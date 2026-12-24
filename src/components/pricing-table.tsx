"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Minus } from "lucide-react";
import { PLANS, formatPrice, type Interval, type Plan, type PlanId } from "@/lib/billing/plans";
import { checkoutAction } from "@/app/app/billing/actions";

const IDS: PlanId[] = ["free", "creator", "pro"];
const features = (p: Plan): [string, boolean][] => [
  [`${p.monthlyCredits} ${p.monthlyCredits === 1 ? "credit" : "credits"} a month`, true],
  [`Up to ${p.maxPages} pages per product`, true],
  ["PDF, Word, Excel", p.exports],
  [p.maxCopies ? `${p.maxCopies} copies per run` : "Personalised copies", p.maxCopies > 0],
  ["Google Sheets", p.googleSheets],
  ["Premium templates", p.premiumTemplates],
  ["Commercial licence", p.commercialLicense],
];

export function PricingTable({ loggedIn, currentPlan }: { loggedIn: boolean; currentPlan?: PlanId }) {
  const [interval, setInterval] = useState<Interval>("year");
  const monthly = (p: Plan) => (interval === "year" ? Math.round(p.priceCents.year / 12) : p.priceCents.month);
  const action = (id: PlanId) => {
    const look = `btn w-full ${id === "creator" ? "btn-light" : "btn-outline"}`;
    if (id === "free") return loggedIn ? null : <Link className={look} href="/signup">Start free</Link>;
    if (id === currentPlan) return <Link className={look} href="/app/billing">Your plan</Link>;
    if (!loggedIn) return <Link className={look} href="/signup?next=/pricing">Choose<span className="sr-only"> {PLANS[id].name}</span></Link>;
    return <form action={checkoutAction}><input type="hidden" name="plan" value={id} /><input type="hidden" name="interval" value={interval} /><button className={look}>Choose<span className="sr-only"> {PLANS[id].name}</span></button></form>;
  };
  return (
    <>
      <div className="mb-7 flex justify-center"><div className="seg" role="group" aria-label="Billing">
        <button type="button" aria-pressed={interval === "month"} onClick={() => setInterval("month")}>Monthly</button>
        <button type="button" aria-pressed={interval === "year"} onClick={() => setInterval("year")}>Yearly, 2 months free</button>
      </div></div>
      <ul className="grid items-stretch gap-5 md:grid-cols-3">
        {IDS.map((id) => {
          const main = id === "creator";
          return (
            <li key={id} className={`flex flex-col gap-6 !p-7 ${main ? "hero" : "card"}`}>
              <div>
                <h2 className="text-[17px] font-semibold">{PLANS[id].name}</h2>
                <p className="mt-2"><span className="text-[40px] font-semibold leading-none tracking-tight tabular-nums">{formatPrice(monthly(PLANS[id]))}</span> <span className={main ? "" : "text-muted"}>a month</span></p>
              </div>
              <ul className="flex-1 space-y-3">
                {features(PLANS[id]).map(([label, on]) => <li key={label} className={`flex items-center gap-2.5 ${on || main ? "" : "text-muted"}`}>{on ? <Check size={17} className={main ? "" : "text-brand"} aria-hidden /> : <Minus size={17} aria-hidden />}<span>{!on && <span className="sr-only">Not included: </span>}{label}</span></li>)}
              </ul>
              {action(id)}
            </li>
          );
        })}
      </ul>
    </>
  );
}
