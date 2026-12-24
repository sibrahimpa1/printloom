import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import puppeteer, { type Browser, type Page } from "puppeteer-core";
import { env } from "../env";
import type { DocSpec } from "../doc/types";
import { fontFilesFor } from "../doc/fonts";
import { withSamples } from "../doc/text";
import { renderDocHtml, sheetGeometry, PAGE_SIZES } from "../doc/render-html";
import { layoutOf, planSheets, withoutBleed } from "../doc/impose";
import { imposePdf } from "./impose";
import { Gate } from "./gate";

const CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
];

export function chromePath(): string {
  const p = env.chromePath ?? CANDIDATES.find((c) => existsSync(c));
  if (!p) throw new Error("PDF export needs Chrome or Chromium. Set CHROME_PATH in .env.");
  return p;
}

// One shared headless browser per process; pages are cheap, browsers are not.
const g = globalThis as unknown as { __plBrowser?: Promise<Browser>; __plGate?: Gate };
async function browser(): Promise<Browser> {
  const current = await g.__plBrowser?.catch(() => null);
  if (current?.connected) return current;
  g.__plBrowser = puppeteer.launch({
    executablePath: chromePath(),
    headless: true,
    // The sandbox stays on. Containers without user namespaces opt out with CHROME_NO_SANDBOX=1.
    args: ["--disable-dev-shm-usage", "--font-render-hinting=none", ...(env.chromeNoSandbox ? ["--no-sandbox"] : [])],
  });
  return g.__plBrowser;
}

export async function closeBrowser() {
  const b = await g.__plBrowser?.catch(() => null);
  g.__plBrowser = undefined;
  await b?.close().catch(() => {});
}

/** At most three documents render at once; the rest wait their turn, and give up after a minute. */
const gate = (g.__plGate ??= new Gate(3, 60_000));

const fontCache = new Map<string, string>();
async function inlineFonts(spec: DocSpec): Promise<(file: string) => string> {
  for (const f of fontFilesFor([spec.theme.headingFont, spec.theme.bodyFont])) {
    if (!fontCache.has(f.file)) fontCache.set(f.file, `data:font/woff2;base64,${(await readFile(join(process.cwd(), "public/fonts", f.file))).toString("base64")}`);
  }
  return (file) => fontCache.get(file) ?? "";
}

/**
 * Open a document in a page that can do nothing but draw: scripts are off and
 * every network request is refused. Fonts and images arrive inside the HTML.
 */
export async function withDocPage<T>(html: string, viewport: { width: number; height: number; deviceScaleFactor?: number }, fn: (page: Page) => Promise<T>): Promise<T> {
  return gate.run(async () => {
    const page = await (await browser()).newPage();
    try {
      page.setDefaultTimeout(45_000);
      await page.setJavaScriptEnabled(false);
      await page.setRequestInterception(true);
      page.on("request", (r) => void (r.url().startsWith("data:") || r.url() === "about:blank" ? r.continue() : r.abort("blockedbyclient")).catch(() => {}));
      await page.setViewport(viewport);
      await page.setContent(html, { waitUntil: "load", timeout: 45_000 });
      await page.evaluate("document.fonts.ready.then(() => true)");
      return await fn(page);
    } finally {
      await page.close().catch(() => {});
    }
  });
}

export async function printHtml(spec: DocSpec, images: Map<string, string>): Promise<string> {
  return renderDocHtml(spec, { mode: "print", fontSrc: await inlineFonts(spec), resolveImage: (b) => (b.assetId ? images.get(b.assetId) : undefined) });
}

/** `images` comes from storage.inlineImages, which checks that the owner may read each one. */
export async function renderPdf(spec: DocSpec, images: Map<string, string> = new Map()): Promise<Buffer> {
  const size = PAGE_SIZES[spec.theme.pageSize];
  const filled = withSamples(spec);
  return withDocPage(await printHtml(filled, images), { width: Math.round(size.w * 96), height: Math.round(size.h * 96) }, (page) => pagePdf(page, filled));
}

/** The product on sheets to fold or to cut, as its print layout says. */
export async function renderSheetsPdf(spec: DocSpec, images: Map<string, string> = new Map()): Promise<Uint8Array> {
  const layout = layoutOf(spec), pages = await renderPdf(withoutBleed(spec), images);
  return imposePdf(planSheets(spec.pages.length, layout.copies, layout, spec.theme.pageSize), withSamples(spec).title, pages);
}

/** Print the open page, and tell the print shop where to cut. */
export async function pagePdf(page: Page, spec: DocSpec): Promise<Buffer> {
  const g = sheetGeometry(spec.theme, spec.print);
  const raw = await page.pdf({ width: `${g.w}in`, height: `${g.h}in`, printBackground: true, preferCSSPageSize: true, margin: { top: 0, right: 0, bottom: 0, left: 0 }, timeout: 60_000 });
  if (!g.bleed) return Buffer.from(raw);
  const pdf = await PDFDocument.load(raw);
  const pt = 72;
  for (const p of pdf.getPages()) {
    p.setTrimBox(g.offset * pt, g.offset * pt, g.trim.w * pt, g.trim.h * pt);
    p.setBleedBox((g.offset - g.bleed) * pt, (g.offset - g.bleed) * pt, (g.trim.w + 2 * g.bleed) * pt, (g.trim.h + 2 * g.bleed) * pt);
  }
  return Buffer.from(await pdf.save());
}
