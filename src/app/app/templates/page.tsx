import { requireUser } from "@/lib/auth/session";
import { getAccount } from "@/lib/billing/entitlements";
import { can } from "@/lib/billing/plans";
import { listTemplates } from "@/lib/templates";
import { kindOf } from "@/components/product-list";
import { TemplateList } from "@/components/template-list";
import { copyTemplateAction } from "./actions";

export const metadata = { title: "Templates" };

export default async function TemplatesPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const user = await requireUser();
  const premiumOk = can((await getAccount(user)).entitlement, "premiumTemplate");
  const kind = kindOf((await searchParams).kind);
  return <TemplateList templates={await listTemplates({ kind: kind || undefined })} kind={kind} premiumOk={premiumOk} use={copyTemplateAction} />;
}
