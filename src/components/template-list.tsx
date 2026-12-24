import Link from "next/link";
import { PageHead } from "./card";
import { Choices } from "./choices";
import { kindChoices, type ListQuery } from "./product-list";
import { TemplateGrid, type Listed } from "./template-grid";

export function TemplateList({ templates, kind, premiumOk, use }: { templates: Listed[]; kind: ListQuery["kind"]; premiumOk: boolean; use: (form: FormData) => Promise<void> }) {
  return (
    <>
      <PageHead title="Templates">
        <Choices label="Kind" value={kind} options={kindChoices((value) => (value ? `/app/templates?kind=${value}` : "/app/templates"))} />
      </PageHead>
      <TemplateGrid templates={templates} action={(t) => (t.premium && !premiumOk ? (
        <Link href="/pricing" className="btn btn-outline btn-sm">See plans</Link>
      ) : (
        <form action={use}><input type="hidden" name="id" value={t.id} /><button className="btn btn-outline btn-sm" aria-label={`Use ${t.title}`}>Use</button></form>
      ))} />
    </>
  );
}
