import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { UserFacingError } from "@/lib/ai/brief";
import { demoProducts, templateLibrary } from "@/lib/demo-data";
import { checkWithoutLayout } from "@/lib/doc/preflight";
import type { DocSpec } from "@/lib/doc/types";
import { KEEP_AUTOMATIC, validateSpec } from "@/lib/project-rules";
import { checkWorkbook } from "@/lib/sheet/check";
import type { SheetSpec } from "@/lib/sheet/types";
import { renderCopiesHtml } from "@/lib/doc/render-html";
import { createApi } from "../demo/api";
import { FIRST, seed, templates } from "../demo/seed";
import { memoryStore } from "../demo/store";
import { doc } from "./helpers";

/** Save times and the random ids Excel wants for data bars. */
const VARIES = /\d{4}-\d\d-\d\dT[\d:.]+Z|\{[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}\}/g;

describe("demo products", () => {
  const library = new Map(templateLibrary().map((t) => [t.slug, t]));
  const products = demoProducts((slug) => library.get(slug)!.spec);

  it("are valid, and so is their history", () => {
    for (const t of library.values()) expect(() => validateSpec(t.kind, t.spec)).not.toThrow();
    for (const p of products) for (const s of [p, ...p.versions]) expect(() => validateSpec(s.spec.kind, s.spec)).not.toThrow();
  });

  it("give the print check and the formula check something to find", () => {
    const by = (title: string) => products.find((p) => p.title === title)!.spec;
    expect(checkWithoutLayout(by("Quiet weekend workbook") as DocSpec).map((i) => i.rule)).toContain("missing-image");
    expect(checkWorkbook(by("Household budget") as SheetSpec)).toHaveLength(2);
  });

  it("don't change the templates they come from", () => {
    expect(structuredClone(library.get("self-care-workbook")!.spec)).toEqual(library.get("self-care-workbook")!.spec);
    expect((library.get("self-care-workbook")!.spec as DocSpec).pages[2].blocks.some((b) => b.id === "extra-lines")).toBe(false);
  });
});

describe("the demo in the browser", () => {
  const started = async () => { const store = memoryStore(); await seed(store); return { store, api: createApi(store) }; };

  it("fills an empty browser once and starts over on request", async () => {
    const { store, api } = await started();
    expect((await api.products({ q: "", kind: "" })).rows.map((p) => p.title)).toEqual(["Quiet weekend workbook", "Orchard supper", "Garden year", "Household budget", "Market stall checklist"]);
    expect(await api.project(FIRST)).toMatchObject({ title: "Quiet weekend workbook", editorState: { mode: "check" } });
    await api.fetch(new Request(`http://x/api/projects/${FIRST}`, { method: "DELETE" }));
    await seed(store);
    expect((await api.products({ q: "", kind: "" })).all).toBe(4);
    await seed(store, true);
    expect((await api.products({ q: "", kind: "" })).all).toBe(5);
  });

  it("finds products by name and kind", async () => {
    const { api } = await started();
    expect((await api.products({ q: "ORCH", kind: "" })).rows).toHaveLength(1);
    expect((await api.products({ q: "", kind: "spreadsheet" })).rows.map((p) => p.title)).toEqual(["Household budget"]);
    expect(await api.products({ q: "nothing", kind: "" })).toMatchObject({ all: 5, rows: [] });
  });

  it("keeps automatic versions apart and doesn't let them pile up", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { api } = await started();
      const save = async (version: number) => (await api.fetch(new Request(`http://x/api/projects/${FIRST}`, { method: "PATCH", body: JSON.stringify({ version, spec: doc([], { title: `v${version}` }) }) }))).status;
      const list = async () => (await (await api.fetch(new Request(`http://x/api/projects/${FIRST}/versions`))).json()).versions as { name: string | null }[];
      const before = (await list()).length;
      await save(9); await save(10);
      expect(await list()).toHaveLength(before + 1);
      for (let v = 11; v < 60; v++) { vi.setSystemTime(Date.now() + 11 * 60_000); expect(await save(v)).toBe(200); }
      const after = await list();
      expect([after.filter((v) => !v.name).length, after.filter((v) => v.name).length]).toEqual([KEEP_AUTOMATIC, 1]);
    } finally { vi.useRealTimers(); }
  });

  it("doesn't lose a save when two arrive together", async () => {
    const { api } = await started();
    const save = (title: string) => api.fetch(new Request(`http://x/api/projects/${FIRST}`, { method: "PATCH", body: JSON.stringify({ version: 9, title }) }));
    expect((await Promise.all([save("one"), save("two")])).map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("makes products from a brief and from templates", async () => {
    const { api } = await started();
    const made = await api.project(await api.make({ kind: "document", category: "planner", topic: "Rainy days", pages: "4", styleId: "boho" }));
    expect(made).toMatchObject({ kind: "document", categorySlug: "planner", version: 1 });
    expect((made!.spec as DocSpec).pages).toHaveLength(4);
    expect(() => api.make({ kind: "spreadsheet", category: "planner", topic: "Rainy days" })).toThrow(UserFacingError);
    const sheet = templates().find((t) => t.kind === "spreadsheet")!;
    expect(await api.project(await api.useTemplate(sheet))).toMatchObject({ title: sheet.title, kind: "spreadsheet" });
  });

  it("prints every copy from the top of a sheet, with customer text escaped", () => {
    const html = renderCopiesHtml([doc([{ id: "a", type: "paragraph", text: "<img src=x>" }]), doc()], "Cards", {});
    expect(html.match(/class="doc"/g)).toHaveLength(2);
    expect(html).toContain(".doc + .doc { break-before: page; }");
    expect(html).toContain("&lt;img src=x&gt;");
    expect(html).not.toMatch(/<img|<script/);
  });

  it("gets the same workbook from the browser build of ExcelJS", async () => {
    const spec = templates().find((t) => t.slug === "shop-dashboard-sheet")!.spec as SheetSpec;
    const parts = async (data: Uint8Array) => { const z = await JSZip.loadAsync(data); return Object.fromEntries(await Promise.all(Object.values(z.files).filter((f) => !f.dir).map(async (f) => [f.name, (await f.async("string")).replace(VARIES, "x")]))); };
    const server = await (await import("@/lib/sheet/xlsx")).buildXlsx(spec);
    vi.resetModules();
    vi.doMock("exceljs", async () => ({ default: ((await import("exceljs/dist/exceljs.min.js" as string)) as { default: unknown }).default }));
    const browser = await (await import("@/lib/sheet/xlsx")).buildXlsx(spec);
    vi.doUnmock("exceljs");
    expect(await parts(browser)).toEqual(await parts(server));
  });
});
