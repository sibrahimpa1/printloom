/** What the browser actually laid out, in inches from the top left corner of the trimmed page. */
export interface BlockBox { id: string; left: number; top: number; right: number; bottom: number }
export interface PageBox { id: string; content: Omit<BlockBox, "id">; blocks: BlockBox[] }

/**
 * Read the layout of a rendered document. The editor calls it on its preview and the
 * server runs the same source inside headless Chrome, so both see the same overflow.
 * It must stay self-contained: the server ships it as text.
 */
export function measureDocument(d: Document): PageBox[] {
  const out: PageBox[] = [];
  d.querySelectorAll<HTMLElement>(".page").forEach((page) => {
    const o = page.getBoundingClientRect();
    // Works at any zoom: the page's own width says how many pixels an inch is.
    const px = o.width / (page.offsetWidth / 96) || 96;
    const box = (r: { left: number; top: number; right: number; bottom: number }) => ({ left: (r.left - o.left) / px, top: (r.top - o.top) / px, right: (r.right - o.left) / px, bottom: (r.bottom - o.top) / px });
    const blocks: BlockBox[] = [];
    page.querySelectorAll<HTMLElement>("[data-block]").forEach((el) => {
      const r = el.getBoundingClientRect();
      const b = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      // Text wider than its block (a long name that can't wrap) spills without growing the block.
      const range = d.createRange();
      range.selectNodeContents(el);
      for (const t of Array.from(range.getClientRects())) {
        b.left = Math.min(b.left, t.left);
        b.right = Math.max(b.right, t.right);
      }
      blocks.push({ id: el.getAttribute("data-block")!, ...box(b) });
    });
    out.push({ id: page.getAttribute("data-page")!, content: box(page.querySelector(".content")!.getBoundingClientRect()), blocks });
  });
  return out;
}

const SLACK = 0.02; // inches; rounding

/** Blocks that stick out of the page's content area, where they would be cut off. */
export function overflowing(p: PageBox): BlockBox[] {
  const c = p.content;
  return p.blocks.filter((b) => b.bottom > c.bottom + SLACK || b.top < c.top - SLACK || b.right > c.right + SLACK || b.left < c.left - SLACK);
}

/** The largest scale at which the content would fit, judged from how far it sticks out now. */
export function neededScale(p: PageBox): number {
  if (!p.blocks.length) return 1;
  const h = p.content.bottom - p.content.top, w = p.content.right - p.content.left;
  const usedH = Math.max(...p.blocks.map((b) => b.bottom)) - Math.min(...p.blocks.map((b) => b.top));
  const usedW = Math.max(...p.blocks.map((b) => b.right)) - Math.min(...p.blocks.map((b) => b.left));
  return Math.min(1, h / usedH, w / usedW);
}
