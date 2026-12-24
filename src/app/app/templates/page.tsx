import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getAccount } from "@/lib/billing/entitlements";
import { can } from "@/lib/billing/plans";
import { listTemplates } from "@/lib/templates";
import { Choices } from "@/components/choices";
import { TemplateGrid } from "@/components/template-grid";
import { copyTemplateAction } from "./actions";

export const metadata = { title: "Templates" };

export default async function TemplatesPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const user = await requireUser();
  const premiumOk = can((await getAccount(user)).entitlement, "premiumTemplate");
  const { kind: k } = await searchParams;
  const kind = k === "document" || k === "spreadsheet" ? k : undefined;
  const templates = await listTemplates({ kind });
  return (
    <>
      <div className="mb-8 flex flex-wrap items-center gap-3">
        <h1 className="title mr-auto">Templates</h1>
        <Choices label="Kind" value={kind ?? ""} options={[["", "All"], ["document", "Documents"], ["spreadsheet", "Spreadsheets"]].map(([value, label]) => ({ value, label, href: value ? `/app/templates?kind=${value}` : "/app/templates" }))} />
      </div>
      <TemplateGrid templates={templates} action={(t) => (t.premium && !premiumOk ? (
        <Link href="/pricing" className="btn btn-outline btn-sm">See plans</Link>
      ) : (
        <form action={copyTemplateAction}><input type="hidden" name="id" value={t.id} /><button className="btn btn-outline btn-sm" aria-label={`Use ${t.title}`}>Use</button></form>
      ))} />
    </>
  );
}
