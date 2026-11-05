import { writeFileSync } from "node:fs";
import { BLUEPRINTS, buildSheetSpec } from "../src/lib/sheet/blueprints";
import { buildXlsx } from "../src/lib/sheet/xlsx";
import { evaluateSpec } from "../src/lib/sheet/evaluate";
const out = process.argv[2];
for (const id of Object.keys(BLUEPRINTS)) {
  const bp = BLUEPRINTS[id];
  const content = bp.demo({ niche: "Etsy sellers", title: bp.name, currency: "USD" });
  const spec = buildSheetSpec(id, content, { title: bp.name, currency: "USD", category: id, theme: { primary: "#2F5D46", accent: "#C9A227", surface: "#E8F0E6", font: "Calibri" } });
  const ev = evaluateSpec(spec);
  console.log(id, "errors:", ev.errors.length, ev.errors.slice(0, 3));
  const first = spec.sheets[0];
  console.log("  sample", JSON.stringify(ev.values[first.name].slice(3, 6).map(r => r.slice(0, 6))));
  writeFileSync(`${out}/${id}.xlsx`, await buildXlsx(spec));
}
