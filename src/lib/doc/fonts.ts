import { FONT_FILES, type FontFile } from "./font-files";

/** Curated font list. The files ship with the app (public/fonts), each with a safe fallback. */
export const FONTS: { name: string; fallback: string; kind: "serif" | "sans" | "display" | "script" }[] = [
  { name: "Inter", fallback: "Arial, sans-serif", kind: "sans" },
  { name: "Poppins", fallback: "Arial, sans-serif", kind: "sans" },
  { name: "Montserrat", fallback: "Arial, sans-serif", kind: "sans" },
  { name: "Nunito", fallback: "Arial, sans-serif", kind: "sans" },
  { name: "DM Sans", fallback: "Arial, sans-serif", kind: "sans" },
  { name: "Space Grotesk", fallback: "Arial, sans-serif", kind: "sans" },
  { name: "Lora", fallback: "Georgia, serif", kind: "serif" },
  { name: "Merriweather", fallback: "Georgia, serif", kind: "serif" },
  { name: "Playfair Display", fallback: "Georgia, serif", kind: "display" },
  { name: "DM Serif Display", fallback: "Georgia, serif", kind: "display" },
  { name: "Libre Baskerville", fallback: "Georgia, serif", kind: "serif" },
  { name: "Fraunces", fallback: "Georgia, serif", kind: "display" },
  { name: "Caveat", fallback: "'Comic Sans MS', cursive", kind: "script" },
  { name: "Great Vibes", fallback: "'Brush Script MT', cursive", kind: "script" },
];

export function fontStack(name: string): string {
  const f = FONTS.find((x) => x.name === name);
  return f ? `'${f.name}', ${f.fallback}` : "Arial, sans-serif";
}

export const fontFilesFor = (names: string[]): FontFile[] => FONT_FILES.filter((f) => names.includes(f.family));

/** @font-face rules for these families. `src` maps a file to a URL (preview) or a data URI (PDF). */
export function fontFaceCss(names: string[], src: (file: string) => string): string {
  return fontFilesFor(names)
    .map((f) => `@font-face { font-family: '${f.family}'; font-style: ${f.style}; font-weight: ${f.weight}; font-display: swap; src: url(${src(f.file)}) format("woff2"); unicode-range: ${f.range}; }`)
    .join("\n");
}
