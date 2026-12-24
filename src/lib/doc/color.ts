const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hexOf = (c: number[]) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** The nearest shade of `color` that reaches `ratio` on `background`: mixed toward black on light paper, toward white on dark. */
export function readable(color: string, background: string, ratio: number): string {
  if (contrast(color, background) >= ratio) return color;
  const from = rgb(color);
  const target = contrast("#000000", background) >= contrast("#ffffff", background) ? 0 : 255;
  for (let t = 0.02; t < 1; t += 0.02) {
    const c = hexOf(from.map((v) => v + (target - v) * t));
    if (contrast(c, background) >= ratio) return c;
  }
  return target ? "#ffffff" : "#000000";
}
