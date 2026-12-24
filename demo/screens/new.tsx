import { useEffect } from "react";
import { PageHead } from "../../src/components/card";
import { GeneratorForm } from "../../src/app/app/new/generator-form";
import { PLANS } from "../../src/lib/billing/plans";
import { CATEGORIES } from "../../src/lib/catalog";

export default function New({ category }: { category?: string }) {
  useEffect(() => { document.title = "New product · Printloom"; }, []);
  return (
    <>
      <PageHead title="New product" />
      <GeneratorForm categories={CATEGORIES.map((c) => ({ ...c, defaultPages: c.defaultPages ?? 4 }))} maxPages={PLANS.creator.maxPages} initialCategory={category} />
    </>
  );
}
