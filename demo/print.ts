import type { DocSpec } from "../src/lib/doc/types";
import type { SheetPlan } from "../src/lib/doc/impose";
import { renderCopiesHtml, renderSheetsHtml } from "../src/lib/doc/render-html";
import { assetUrl } from "./urls";

let frame: HTMLIFrameElement | null = null;

/**
 * Hand the finished pages to the browser's print dialog, on the paper size the design asks for
 * (with bleed and crop marks if it has them), or on shared sheets when there is a plan for them.
 */
export async function print(copies: DocSpec[], { plan, title = copies[0]?.title }: { plan?: SheetPlan; title?: string } = {}) {
  if (!copies.length) return;
  frame?.remove();
  const f = (frame = document.createElement("iframe"));
  f.title = "Print";
  f.tabIndex = -1;
  f.setAttribute("aria-hidden", "true");
  f.sandbox.add("allow-same-origin", "allow-modals"); // no scripts: it only has to be drawn
  f.style.cssText = "position:fixed;left:-3000px;top:0;width:900px;height:1200px;border:0;visibility:hidden";
  f.srcdoc = plan ? renderSheetsHtml(copies, plan, title, { resolveImage: assetUrl }) : renderCopiesHtml(copies, title, { resolveImage: assetUrl });
  const loaded = new Promise((resolve) => { f.onload = resolve; });
  document.body.append(f);
  await loaded;
  void f.contentDocument!.body.offsetHeight; // lay out, so the fonts it needs start loading
  await f.contentDocument!.fonts.ready;
  f.contentWindow!.focus();
  f.contentWindow!.print();
}
