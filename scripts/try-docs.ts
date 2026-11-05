import { writeFileSync } from "node:fs";
import { DOCUMENT_CATEGORIES } from "../src/lib/catalog";
import { STYLE_PRESETS } from "../src/lib/doc/themes";
import { demoDocument } from "../src/lib/ai/demo";
import { assembleDoc } from "../src/lib/ai/generate";
import { renderPdf } from "../src/lib/export/pdf";
import { renderDocx } from "../src/lib/export/docx";
const out = process.argv[2];
const picks = process.argv.slice(3);
for (const [i, c] of DOCUMENT_CATEGORIES.entries()) {
  if (picks.length && !picks.includes(c.slug)) continue;
  const params = { kind: "document" as const, category: c.slug, topic: `${c.name} demo`, niche: "Mindfulness", audience: "Busy moms", styleId: STYLE_PRESETS[i % STYLE_PRESETS.length].id, pages: c.defaultPages ?? 4, tone: "Warm", pageSize: "letter" as const, currency: "USD", instructions: "" };
  const spec = assembleDoc(demoDocument(params), params);
  const t = Date.now();
  writeFileSync(`${out}/${c.slug}.pdf`, await renderPdf(spec));
  writeFileSync(`${out}/${c.slug}.docx`, await renderDocx(spec));
  console.log(c.slug, spec.theme.styleId, spec.pages.length, "pages", Date.now() - t, "ms");
}
process.exit(0);
