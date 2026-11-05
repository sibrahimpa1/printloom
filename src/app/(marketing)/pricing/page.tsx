import { getUser } from "@/lib/auth/session";
import { getAccount } from "@/lib/billing/entitlements";
import { PricingTable } from "@/components/pricing-table";
import { features } from "@/lib/env";

export const metadata = { title: "Pricing" };

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  const user = await getUser();
  const account = user ? await getAccount(user) : null;
  const { checkout } = await searchParams;
  return (
    <section className="mx-auto max-w-5xl px-5 py-16">
      <div className="mb-10 text-center">
        <h1 className="display text-5xl font-semibold">Simple, creator-friendly pricing</h1>
        <p className="mt-3 text-ink-2">Every plan includes the full editor. Paid plans unlock downloads, Google Sheets and more AI credits.</p>
        {checkout === "cancelled" && <p className="mx-auto mt-4 w-fit rounded-lg bg-coral-50 px-3 py-2 text-sm">Checkout was cancelled — you have not been charged.</p>}
        {!features.stripeLive && <p className="mx-auto mt-4 w-fit rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand">Demo billing: Stripe keys aren&apos;t configured, so subscribing activates a simulated plan.</p>}
      </div>
      <PricingTable loggedIn={!!user} currentPlan={account?.entitlement.active ? account.entitlement.plan.id : undefined} />
      <p className="mt-8 text-center text-xs text-muted">Credits reset every month. A credit generates one spreadsheet or a document of up to 6 pages (longer documents use 2–3 credits). Failed generations are never charged.</p>
    </section>
  );
}
