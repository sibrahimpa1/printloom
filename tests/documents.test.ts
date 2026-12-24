import { describe, expect, it, vi, afterEach } from "vitest";
import JSZip from "jszip";
import { DOCUMENT_CATEGORIES, CATEGORIES } from "@/lib/catalog";
import { demoDocument } from "@/lib/ai/demo";
import { assembleDoc } from "@/lib/ai/generate";
import { docSpecSchema } from "@/lib/doc/types";
import { renderDocHtml, calendarMatrix } from "@/lib/doc/render-html";
import { renderDocx } from "@/lib/export/docx";
import { STYLE_PRESETS } from "@/lib/doc/themes";
import type { GenerateParams } from "@/lib/ai/schemas";

const params = (category: string, pages = 5, styleId = "minimal"): GenerateParams => ({ kind: "document", category, topic: "Test Product", niche: "Testing", audience: "Testers", styleId, pages, tone: "Warm", pageSize: "letter", currency: "USD", instructions: "" });

describe("catalog", () => {
  it("offers 20+ product categories including spreadsheets", () => {
    expect(CATEGORIES.length).toBeGreaterThanOrEqual(20);
    expect(DOCUMENT_CATEGORIES.length).toBeGreaterThanOrEqual(20);
    expect(new Set(CATEGORIES.map((c) => c.slug)).size).toBe(CATEGORIES.length);
  });
});

describe.each(DOCUMENT_CATEGORIES.map((c) => c.slug))("document generator: %s", (slug) => {
  it("builds a valid, renderable DocSpec with the requested page count", () => {
    const n = slug === "invitation" ? 1 : 4;
    const spec = assembleDoc(demoDocument(params(slug, n)), params(slug, n));
    expect(() => docSpecSchema.parse(spec)).not.toThrow();
    expect(spec.pages.length).toBe(n);
    const html = renderDocHtml(spec, { mode: "print" });
    for (const b of spec.pages.flatMap((p) => p.blocks)) expect(html).toContain(`data-block="${b.id}"`);
    expect(html.match(/class="page /g)).toHaveLength(n);
  });
});

describe("renderer", () => {
  it("escapes user text (no HTML injection into previews/PDFs)", () => {
    const spec = assembleDoc(demoDocument(params("guide", 2)), params("guide", 2));
    spec.pages[1].blocks.push({ id: "x1", type: "paragraph", text: '<img src=x onerror="alert(1)">' });
    const html = renderDocHtml(spec, { mode: "print" });
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x");
  });

  it("builds correct month grids", () => {
    // 1 Nov 2026 is a Sunday → Monday-first grid starts with 6 blanks.
    const m = calendarMatrix(2026, 11, "mon");
    expect(m[0].slice(0, 6)).toEqual([null, null, null, null, null, null]);
    expect(m[0][6]).toBe(1);
    expect(m.flat().filter(Boolean)).toHaveLength(30);
    expect(calendarMatrix(2028, 2, "sun").flat().filter(Boolean)).toHaveLength(29);
  });

  it("applies every style preset", () => {
    for (const s of STYLE_PRESETS) {
      const spec = assembleDoc(demoDocument(params("planner", 2, s.id)), params("planner", 2, s.id));
      const html = renderDocHtml(spec, { mode: "print" });
      expect(html).toContain(s.theme.palette.primary);
      expect(html).toContain(`@font-face { font-family: '${s.theme.headingFont}'`); // self-hosted, no Google Fonts request
    }
  });
});

describe("DOCX export", () => {
  it("produces a Word document containing the content", async () => {
    const spec = assembleDoc(demoDocument(params("workbook", 3)), params("workbook", 3));
    const zip = await JSZip.loadAsync(await renderDocx(spec));
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain("Test Product");
    expect(xml).toContain("<w:tbl>");
    expect((xml.match(/<w:sectPr/g) ?? []).length).toBe(3);
  });
});

describe("Claude integration", () => {
  afterEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  it("uses demo content when no API key is configured", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const { generateDocument } = await import("@/lib/ai/generate");
    const r = await generateDocument(params("ebook", 3));
    expect(r.demo).toBe(true);
    expect(r.spec.pages).toHaveLength(3);
  });

  it("sends a structured-output request and assembles the parsed result", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
    const calls: Record<string, unknown>[] = [];
    vi.doMock("@anthropic-ai/sdk", () => ({
      default: class {
        beta = { messages: { stream: (req: Record<string, unknown>) => { calls.push(req); return { finalMessage: async () => ({
          model: "claude-opus-5-5", stop_reason: "end_turn", usage: { input_tokens: 1200, output_tokens: 3400 }, content: [],
          parsed_output: { title: "AI Title", subtitle: "Sub", pages: [{ layout: "cover", blocks: [{ type: "heading", text: "AI Title", level: 1 }] }, { layout: "standard", blocks: [{ type: "table", columns: ["A", "B"], rows: [["", ""]] }, { type: "tracker", title: "T", rows: ["x"], columns: ["M", "T"] }] }] },
        }) }; } } };
      },
    }));
    const { generateDocument } = await import("@/lib/ai/generate");
    const r = await generateDocument(params("planner", 2));
    expect(r.demo).toBe(false);
    expect(r.spec.title).toBe("AI Title");
    expect(r.spec.pages[1].blocks.map((b) => b.type)).toEqual(["table", "tracker"]);
    expect(r.costUsd).toBeCloseTo((1200 * 4 + 3400 * 20) / 1e6, 8);
    const req = calls[0];
    expect(req.model).toBe("claude-opus-5-5");
    expect((req.output_config as { format: { type: string } }).format.type).toBe("json_schema");
    expect(req.fallbacks).toBe("default");
  });

  it("surfaces refusals as a user-facing error", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
    vi.doMock("@anthropic-ai/sdk", () => ({
      default: class { beta = { messages: { stream: () => ({ finalMessage: async () => ({ stop_reason: "refusal", usage: { input_tokens: 1, output_tokens: 0 }, content: [] }) }) } }; },
    }));
    const { generateDocument } = await import("@/lib/ai/generate");
    await expect(generateDocument(params("planner", 2))).rejects.toThrow(/declined/);
  });
});
