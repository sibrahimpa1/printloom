import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getAccount } from "@/lib/billing/entitlements";
import { can } from "@/lib/billing/plans";
import { listTemplates } from "@/lib/templates";
import { TemplateGrid } from "@/components/template-grid";
import { copyTemplateAction } from "./actions";

export const metadata = { title: "Templates" };

export default async function TemplatesPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const user = await requireUser();
  const premiumOk = can((await getAccount(user)).entitlement, "premiumTemplate");
  const { kind } = await searchParams;
  const templates = await listTemplates({ kind: kind === "document" || kind === "spreadsheet" ? kind : undefined });
  return (
    <div className="mx-auto max-w-7xl px-5 py-8 md:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-3xl font-semibold">Template library</h1>
          <p className="text-muted">Start from a polished design and make it yours in the editor. No credits needed.</p>
        </div>
        <div className="flex gap-1 rounded-full border border-line bg-white p-1 text-sm font-semibold">
          {[["", "All"], ["document", "Documents"], ["spreadsheet", "Spreadsheets"]].map(([k, l]) => (
            <Link key={k} href={k ? `/app/templates?kind=${k}` : "/app/templates"} className={`rounded-full px-3 py-1 ${(kind ?? "") === k ? "bg-ink text-white" : "text-ink-2"}`}>{l}</Link>
          ))}
        </div>
      </div>
      <TemplateGrid
        templates={templates}
        locked={(t) => t.premium && !premiumOk}
        action={(t) => t.premium && !premiumOk ? (
          <Link href="/pricing" className="btn btn-outline btn-sm w-full">Unlock with Creator</Link>
        ) : (
          <form action={copyTemplateAction}><input type="hidden" name="id" value={t.id} /><button className="btn btn-dark btn-sm w-full">Use template</button></form>
        )}
      />
    </div>
  );
}
