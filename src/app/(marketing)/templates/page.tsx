import Link from "next/link";
import { listTemplates } from "@/lib/templates";
import { TemplateGrid } from "@/components/template-grid";

export const metadata = { title: "Templates" };
export const dynamic = "force-dynamic";

export default async function PublicTemplates() {
  const templates = await listTemplates();
  return (
    <section className="mx-auto max-w-7xl px-5 py-14">
      <h1 className="display text-5xl font-semibold">Template library</h1>
      <p className="mb-10 mt-3 max-w-2xl text-ink-2">{templates.length} ready-to-edit designs — planners, e-books, invitations, calendars and spreadsheets with working formulas.</p>
      <TemplateGrid templates={templates} action={() => <Link href="/signup?next=/app/templates" className="btn btn-dark btn-sm w-full">Use this template</Link>} />
    </section>
  );
}
