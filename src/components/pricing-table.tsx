"use client";

import { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { PLANS, formatPrice, type PlanId } from "@/lib/billing/plans";
import { checkoutAction } from "@/app/app/billing/actions";

export function PricingTable({ loggedIn, currentPlan }: { loggedIn: boolean; currentPlan?: PlanId }) {
  const [interval, setInterval] = useState<"month" | "year">("year");
  return (
    <div>
      <div className="mx-auto mb-10 flex w-fit rounded-full border border-line bg-white p-1 text-sm font-semibold">
        {(["month", "year"] as const).map((i) => (
          <button key={i} onClick={() => setInterval(i)} className={`rounded-full px-4 py-1.5 ${interval === i ? "bg-ink text-white" : "text-ink-2"}`}>
            {i === "month" ? "Monthly" : "Annual"} {i === "year" && <span className={interval === i ? "text-coral" : "text-mint"}>· 2 months free</span>}
          </button>
        ))}
      </div>
      <div className="grid gap-5 md:grid-cols-3">
        {(Object.keys(PLANS) as PlanId[]).map((id) => {
          const p = PLANS[id];
          const price = p.priceCents[interval];
          const highlight = id === "creator";
          return (
            <div key={id} className={`card relative flex flex-col p-6 ${highlight ? "border-brand shadow-[0_20px_50px_-24px_rgba(91,75,219,.55)]" : ""}`}>
              {highlight && <span className="chip absolute -top-3 left-6 bg-brand text-white">Most popular</span>}
              <h3 className="text-lg font-semibold">{p.name}</h3>
              <p className="text-sm text-muted">{p.tagline}</p>
              <p className="mt-5 flex items-baseline gap-1">
                <span className="display text-4xl font-semibold">{formatPrice(interval === "year" && price ? Math.round(price / 12) : price)}</span>
                <span className="text-sm text-muted">/ month</span>
              </p>
              <p className="h-5 text-xs text-muted">{price && interval === "year" ? `${formatPrice(price)} billed yearly` : ""}</p>
              <ul className="my-6 flex-1 space-y-2 text-sm">
                {p.features.map((f) => <li key={f} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-mint" />{f}</li>)}
              </ul>
              {id === "free" ? (
                <Link className="btn btn-outline" href={loggedIn ? "/app" : "/signup"}>{loggedIn ? "Go to studio" : "Start free"}</Link>
              ) : currentPlan === id ? (
                <Link className="btn btn-outline" href="/app/billing">Current plan</Link>
              ) : loggedIn ? (
                <form action={checkoutAction}>
                  <input type="hidden" name="plan" value={id} />
                  <input type="hidden" name="interval" value={interval} />
                  <button className={`btn w-full ${highlight ? "btn-primary" : "btn-dark"}`}>Subscribe to {p.name}</button>
                </form>
              ) : (
                <Link className={`btn ${highlight ? "btn-primary" : "btn-dark"}`} href="/signup?next=/pricing">Get {p.name}</Link>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
