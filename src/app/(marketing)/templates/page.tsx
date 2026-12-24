import Link from "next/link";
import { listTemplates } from "@/lib/templates";
import { TemplateGrid } from "@/components/template-grid";

export const metadata = { title: "Templates" };
export const dynamic = "force-dynamic";

export default async function PublicTemplates() {
  return (
    <section className="mx-auto max-w-6xl px-5 py-12">
      <h1 className="title mb-8">Templates</h1>
      <TemplateGrid templates={await listTemplates()} action={(t) => <Link href="/signup?next=/app/templates" className="btn btn-outline btn-sm" aria-label={`Use ${t.title}`}>Use</Link>} />
    </section>
  );
}
