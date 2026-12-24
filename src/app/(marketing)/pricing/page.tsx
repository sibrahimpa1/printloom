import { getUser } from "@/lib/auth/session";
import { getAccount } from "@/lib/billing/entitlements";
import { PricingTable } from "@/components/pricing-table";

export const metadata = { title: "Pricing" };

const NOTES: Record<string, string> = { cancelled: "Checkout was cancelled. You have not been charged.", unavailable: "Paid plans can't be bought on this server yet." };

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ checkout?: string; reason?: string }> }) {
  const user = await getUser();
  const account = user ? await getAccount(user) : null;
  const { checkout, reason } = await searchParams;
  const note = NOTES[checkout ?? ""] ?? (reason === "premium-template" ? "That template is part of the Creator and Pro plans." : null);
  return (
    <section className="mx-auto max-w-4xl px-5 py-12">
      <h1 className="title mb-6">Pricing</h1>
      {note && <p className="note mb-6" role="status">{note}</p>}
      <PricingTable loggedIn={!!user} currentPlan={account?.entitlement.active ? account.entitlement.plan.id : undefined} />
      <p className="mt-6 text-[13px] text-muted">One credit makes a spreadsheet or a document of up to 6 pages. Failed ones are free.</p>
    </section>
  );
}
