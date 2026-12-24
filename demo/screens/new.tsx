import { useEffect } from "react";
import { GeneratorForm } from "../../src/app/app/new/generator-form";
import { PLANS } from "../../src/lib/billing/plans";
import { CATEGORIES } from "../../src/lib/catalog";

export default function New({ category }: { category?: string }) {
  useEffect(() => { document.title = "New product · Printloom"; }, []);
  return (
    <>
      <h1 className="title mb-6">New product</h1>
      <GeneratorForm categories={CATEGORIES.map((c) => ({ ...c, defaultPages: c.defaultPages ?? 4 }))} maxPages={PLANS.creator.maxPages} initialCategory={category} />
    </>
  );
}
