import { existsSync } from "node:fs";
import puppeteer, { type Browser } from "puppeteer-core";
import { env } from "../env";
import type { DocSpec } from "../doc/types";
import { renderDocHtml, PAGE_SIZES } from "../doc/render-html";
import { readAssetDataUri } from "../storage";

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
const g = globalThis as unknown as { __plBrowser?: Promise<Browser> };
async function browser(): Promise<Browser> {
  if (g.__plBrowser) {
    const b = await g.__plBrowser.catch(() => null);
    if (b?.connected) return b;
  }
  g.__plBrowser = puppeteer.launch({
    executablePath: chromePath(),
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none"],
  });
  return g.__plBrowser;
}

/** Inline uploaded images as data URIs so the PDF never depends on the session. */
export async function inlineImages(spec: DocSpec): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const page of spec.pages) {
    for (const b of page.blocks) {
      if (b.type === "image" && b.assetId && !map.has(b.assetId)) {
        const uri = await readAssetDataUri(b.assetId).catch(() => null);
        if (uri) map.set(b.assetId, uri);
      }
    }
  }
  return map;
}

export async function renderPdf(spec: DocSpec): Promise<Buffer> {
  const images = await inlineImages(spec);
  const html = renderDocHtml(spec, { mode: "print", resolveImage: (b) => (b.assetId ? images.get(b.assetId) : b.url) });
  const b = await browser();
  const page = await b.newPage();
  try {
    await page.setContent(html, { waitUntil: "load", timeout: 45_000 });
    await page.evaluate(() => document.fonts.ready);
    const size = PAGE_SIZES[spec.theme.pageSize];
    const pdf = await page.pdf({
      width: `${size.w}in`,
      height: `${size.h}in`,
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
    });
    return Buffer.from(pdf);
  } finally {
    await page.close().catch(() => {});
  }
}

/** PNG of one page — used for template thumbnails and README screenshots. */
export async function renderPagePng(spec: DocSpec, pageIndex = 0, width = 600): Promise<Buffer> {
  const html = renderDocHtml(spec, { mode: "thumb", pages: [pageIndex] });
  const b = await browser();
  const page = await b.newPage();
  try {
    const size = PAGE_SIZES[spec.theme.pageSize];
    await page.setViewport({ width: Math.round(size.w * 96), height: Math.round(size.h * 96), deviceScaleFactor: width / (size.w * 96) });
    await page.setContent(html, { waitUntil: "load", timeout: 45_000 });
    const shot = await page.screenshot({ type: "png" });
    return Buffer.from(shot);
  } finally {
    await page.close().catch(() => {});
  }
}
