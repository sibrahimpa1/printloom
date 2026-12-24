/**
 * Opens the built demo the way a static host serves it and uses it at three widths.
 * Fails on a console error, a missing file, a request to anywhere else or a page that scrolls sideways.
 * Usage: npm run demo:build && npm run demo:check
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { chromium, type Page } from "playwright-core";
import { chromePath } from "../src/lib/export/pdf";

const BASE = "/printloom/", PORT = Number(process.env.DEMO_PORT ?? 4180), SITE = `http://localhost:${PORT}${BASE}`;
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const path = normalize(new URL(req.url!, SITE).pathname);
  const file = join("out", path.slice(BASE.length) || "index.html");
  const data = path.startsWith(BASE) ? await readFile(file).catch(() => null) : null;
  // GitHub Pages sends the same header, and the sandboxed previews need it for their fonts.
  res.writeHead(data ? 200 : 404, { "content-type": TYPES[extname(file)] ?? "text/plain", "access-control-allow-origin": "*" }).end(data);
}).listen(PORT);

const browser = await chromium.launch({ executablePath: chromePath(), args: process.env.CHROME_NO_SANDBOX === "1" ? ["--no-sandbox"] : [] });
const mode = (page: Page, name: string) => page.getByRole("navigation", { name: "Editor" }).getByRole("button", { name }).click();
try {
  for (const width of [1400, 1024, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 860 }, acceptDownloads: true });
    const page = await context.newPage(), wrong: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") wrong.push(m.text()); });
    page.on("pageerror", (e) => wrong.push(e.message));
    page.on("response", (r) => { if (r.status() >= 400) wrong.push(`${r.status()} ${r.url()}`); });
    page.on("request", (r) => { if (!r.url().startsWith(SITE) && !/^(data|blob):/.test(r.url())) wrong.push(`Outside request: ${r.url()}`); });
    const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), `Sideways scroll at ${width}: ${page.url()}`);
    const saved = async () => { await page.waitForTimeout(1100); await page.locator("[data-testid=save-status]", { hasText: "Saved" }).waitFor(); };

    // Print problems, fixed and still fixed after a reload.
    await page.goto(SITE);
    await page.getByRole("button", { name: "Fix all" }).click();
    await page.getByText("Ready to print").waitFor();
    await saved();
    await page.reload();
    await page.getByText("Ready to print").waitFor();
    await fits();
    const [word] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-docx").click()]);
    assert.equal(word.suggestedFilename(), "quiet-weekend-workbook.docx");
    await mode(page, "Versions");
    await page.getByRole("button", { name: /^Sent to Ines/ }).click();
    await page.getByRole("button", { name: "Restore", exact: true }).waitFor();
    await fits();

    // One copy per guest, then the browser's print dialog.
    await page.goto(`${SITE}#/app/projects/orchard-supper`);
    await mode(page, "Personalise");
    await page.getByRole("button", { name: "Try a sample list" }).click();
    await page.getByRole("button", { name: /^To check 1/ }).waitFor();
    await fits();
    await page.getByRole("button", { name: /^Print 18 copies/ }).click();
    await page.locator("iframe[title=Print]").waitFor({ state: "attached" });

    // The same cards, four to a sheet; then the workbook as a booklet.
    const printed = () => page.waitForFunction(() => (document.querySelector("iframe[title=Print]") as HTMLIFrameElement | null)?.srcdoc.match(/class="side"/g)?.length);
    await mode(page, "Print");
    await page.getByRole("button", { name: "Sheet 1, front: turn over" }).click();
    await page.getByRole("button", { name: "Sheet 1, back: turn over" }).waitFor();
    await fits();
    await page.getByRole("button", { name: "Print 5 sheets" }).click();
    assert.equal(await (await printed()).jsonValue(), 10);
    await page.goto(SITE);
    await mode(page, "Print");
    await page.getByRole("button", { name: "Booklet" }).click();
    await page.getByRole("button", { name: "Print 2 sheets" }).waitFor();
    await fits();
    await saved();

    await page.goto(`${SITE}#/app/projects/household-budget`);
    await mode(page, "Check");
    await page.getByText("2 problems").waitFor();
    await page.getByRole("button", { name: "Fix all" }).click();
    await page.getByText("2 problems").waitFor({ state: "detached" });
    await saved();
    const [excel] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-xlsx").click()]);
    assert.equal(excel.suggestedFilename(), "household-budget.xlsx");
    await fits();

    for (const path of ["/app", "/app/templates", "/app/new"]) {
      await page.goto(`${SITE}#${path}`);
      await page.locator("h1").waitFor();
      await page.waitForTimeout(500);
      await fits();
    }
    assert.deepEqual(wrong, []);
    await context.close();
    console.log(`${width} ok`);
  }
} finally {
  await browser.close();
  server.close();
}
