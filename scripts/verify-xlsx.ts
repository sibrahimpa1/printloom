/**
 * Independent check that every spreadsheet blueprint really calculates:
 * builds each workbook WITHOUT cached formula results, lets LibreOffice
 * recalculate it headlessly, and compares every numeric cell with
 * Printloom's own formula engine. Usage: npm run verify:xlsx
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BLUEPRINTS, buildSheetSpec } from "../src/lib/sheet/blueprints";
import { buildXlsx } from "../src/lib/sheet/xlsx";
import { evaluateSpec } from "../src/lib/sheet/evaluate";

const dir = mkdtempSync(join(tmpdir(), "printloom-verify-"));
const profile = join(dir, "profile");
mkdirSync(join(profile, "user"), { recursive: true });
// Force LibreOffice to recalculate every formula on load.
writeFileSync(join(profile, "user", "registrymodifications.xcu"), `<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<item oor:path="/org.openoffice.Office.Calc/Formula/Load"><prop oor:name="OOXMLRecalcMode" oor:op="fuse"><value>0</value></prop></item>
</oor:items>`);

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cur); cur = ""; }
    else if (ch === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
    else if (ch !== "\r") cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

const soffice = process.env.SOFFICE ?? "soffice";
let failures = 0, compared = 0;
for (const id of Object.keys(BLUEPRINTS)) {
  const bp = BLUEPRINTS[id];
  const spec = buildSheetSpec(id, bp.demo({ niche: "Verification", title: bp.name, currency: "USD" }), { title: bp.name, currency: "USD", category: id, theme: { primary: "#1E3A5F", accent: "#14B8A6", surface: "#E6F2F5", font: "Calibri" } });
  const ours = evaluateSpec(spec).values;
  const file = join(dir, `${id}.xlsx`);
  writeFileSync(file, await buildXlsx(spec, { cacheResults: false }));
  execFileSync(soffice, [`-env:UserInstallation=file://${profile}`, "--headless", "--convert-to", "csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,false,false,false,false,-1", "--outdir", dir, file], { stdio: "ignore" });
  for (const sheet of spec.sheets) {
    const csv = join(dir, `${id}-${sheet.name}.csv`);
    if (!existsSync(csv)) { console.error(`✗ ${id}/${sheet.name}: LibreOffice produced no output`); failures++; continue; }
    const lo = parseCsv(readFileSync(csv, "utf8"));
    sheet.rows.forEach((line, r) => line.forEach((cell, c) => {
      if (!cell?.f) return;
      const mine = ours[sheet.name][r][c];
      const theirs = lo[r]?.[c] ?? "";
      if (typeof mine !== "number") return;
      compared++;
      const md = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(theirs);
      const num = md
        ? Math.round((Date.UTC(+md[3], +md[1] - 1, +md[2]) - Date.UTC(1899, 11, 30)) / 86400000)
        : theirs.endsWith("%") ? Number(theirs.slice(0, -1)) / 100 : Number(theirs);
      if (!Number.isFinite(num) || Math.abs(num - mine) > Math.max(0.01, Math.abs(mine) * 1e-6)) {
        if (failures < 20) console.error(`✗ ${id}/${sheet.name}!R${r + 1}C${c + 1} =${cell.f}: printloom=${mine} libreoffice=${theirs}`);
        failures++;
      }
    }));
  }
  console.log(`✓ ${id}: ${spec.sheets.map((s) => s.name).join(", ")}`);
}
console.log(`\n${compared} formula cells compared, ${failures} mismatches`);
process.exit(failures ? 1 : 0);
