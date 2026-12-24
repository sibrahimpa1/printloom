import type { DocSpec } from "../doc/types";
import { measureDocument, type PageBox } from "../doc/measure";
import { PAGE_SIZES, renderDocBody } from "../doc/render-html";
import type { Page } from "puppeteer-core";
import { printHtml, withDocPage } from "./pdf";

// Bundlers may wrap named functions in a helper the page doesn't have.
const SOURCE = `(() => { const __name = (f) => f; return (${measureDocument.toString()})(document); })()`;

export async function measurePage(page: Page): Promise<PageBox[]> {
  return (await page.evaluate(SOURCE)) as PageBox[];
}

/** One browser page that can lay out many versions of a document in a row. */
export async function withLayout<T>(spec: DocSpec, images: Map<string, string>, fn: (measure: (s: DocSpec) => Promise<PageBox[]>, page: Page) => Promise<T>): Promise<T> {
  const size = PAGE_SIZES[spec.theme.pageSize];
  return withDocPage(await printHtml(spec, images), { width: Math.round(size.w * 96), height: Math.round(size.h * 96) }, async (page) => {
    const measure = async (s: DocSpec) => {
      const body = renderDocBody(s, { mode: "print", resolveImage: (b) => (b.assetId ? images.get(b.assetId) : undefined) });
      await page.evaluate(`document.title = ${JSON.stringify(s.title)}; document.getElementById("pl-root").innerHTML = ${JSON.stringify(body)}; document.fonts.ready.then(() => true)`);
      return measurePage(page);
    };
    return fn(measure, page);
  });
}
