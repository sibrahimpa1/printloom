import Link from "next/link";
import { listTemplates } from "@/lib/templates";
import { PageHead } from "@/components/card";
import { TemplateGrid } from "@/components/template-grid";

export const metadata = { title: "Templates" };
export const dynamic = "force-dynamic";

export default async function PublicTemplates() {
  return (
    <section className="mx-auto max-w-[1248px] px-3 py-6 md:px-6">
      <PageHead title="Templates" />
      <TemplateGrid templates={await listTemplates()} action={(t) => <Link href="/signup?next=/app/templates" className="btn btn-outline btn-sm" aria-label={`Use ${t.title}`}>Use</Link>} />
    </section>
  );
}
