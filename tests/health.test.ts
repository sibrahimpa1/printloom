import { describe, expect, it } from "vitest";
import { demoProducts, templateLibrary } from "@/lib/demo-data";
import { healthOf } from "@/lib/health";

const library = new Map(templateLibrary().map((t) => [t.slug, t]));
const health = (title: string) => {
  const p = demoProducts((slug) => library.get(slug)!.spec).find((x) => x.title === title)!;
  return healthOf({ kind: library.get(p.template)!.kind, status: "ready", spec: p.spec });
};

describe("how a product is doing", () => {
  it("counts the pages of a document that have something to fix", () => {
    expect(health("Quiet weekend workbook")).toEqual({ issues: ["Empty image on page 3"], pages: 7, flagged: 1 });
    expect(health("Orchard supper")).toEqual({ issues: [], pages: 2, flagged: 0 });
  });
  it("counts sheets of a workbook, once each", () => {
    const { issues, pages, flagged } = health("Household budget");
    expect([issues.length, pages, flagged]).toEqual([2, 2, 1]);
  });
  it("has nothing to say about a product that isn't made yet", () => {
    expect(healthOf({ kind: "document", status: "generating", spec: null })).toEqual({ issues: [], pages: 0, flagged: 0 });
  });
});
