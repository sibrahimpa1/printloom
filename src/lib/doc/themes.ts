import type { Theme } from "./types";

/** Curated font list: every font is on Google Fonts and has a safe fallback. */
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
  return `'${name}', ${f?.fallback ?? "Arial, sans-serif"}`;
}

export interface StylePreset {
  id: string;
  name: string;
  mood: string;
  theme: Theme;
}

const base = { baseSize: 11, pageSize: "letter" as const, margins: "normal" as const, radius: 10 };

export const STYLE_PRESETS: StylePreset[] = [
  { id: "minimal", name: "Clean Minimal", mood: "calm, airy, lots of whitespace", theme: { ...base, styleId: "minimal", headingFont: "DM Sans", bodyFont: "Inter", ornament: "none", radius: 6,
    palette: { primary: "#111827", secondary: "#4B5563", accent: "#2563EB", background: "#FFFFFF", surface: "#F3F4F6", text: "#1F2937", muted: "#9CA3AF" } } },
  { id: "boho", name: "Warm Boho", mood: "earthy terracotta and sand, soft and handmade", theme: { ...base, styleId: "boho", headingFont: "Fraunces", bodyFont: "Nunito", ornament: "corner",
    palette: { primary: "#9A4A2E", secondary: "#C47A5A", accent: "#D9A066", background: "#FFFBF5", surface: "#F6E7D8", text: "#3D2B23", muted: "#A08B7D" } } },
  { id: "pastel", name: "Soft Pastel", mood: "gentle, friendly, pastel pink and lavender", theme: { ...base, styleId: "pastel", headingFont: "Poppins", bodyFont: "Nunito", ornament: "dots", radius: 16,
    palette: { primary: "#B4547C", secondary: "#8B7FC7", accent: "#F4A6C0", background: "#FFFAFC", surface: "#F8EAF2", text: "#3F3346", muted: "#A496AA" } } },
  { id: "modern-bold", name: "Modern Bold", mood: "confident, high contrast, energetic", theme: { ...base, styleId: "modern-bold", headingFont: "Montserrat", bodyFont: "Inter", ornament: "band", radius: 4,
    palette: { primary: "#0F172A", secondary: "#334155", accent: "#F97316", background: "#FFFFFF", surface: "#FFF1E6", text: "#0F172A", muted: "#94A3B8" } } },
  { id: "elegant", name: "Elegant Classic", mood: "refined serif typography, ivory and gold", theme: { ...base, styleId: "elegant", headingFont: "Playfair Display", bodyFont: "Lora", ornament: "frame", radius: 2,
    palette: { primary: "#1E2A3A", secondary: "#5B6B7F", accent: "#B8924A", background: "#FFFDF8", surface: "#F5EFE3", text: "#2A2A2A", muted: "#A39E93" } } },
  { id: "botanical", name: "Botanical Green", mood: "fresh sage greens, natural and calm", theme: { ...base, styleId: "botanical", headingFont: "DM Serif Display", bodyFont: "DM Sans", ornament: "corner",
    palette: { primary: "#2F5D46", secondary: "#5E8C6A", accent: "#C9A227", background: "#FBFDF9", surface: "#E8F0E6", text: "#1F2D25", muted: "#8DA195" } } },
  { id: "playful", name: "Playful Kids", mood: "bright primary colours, rounded and fun", theme: { ...base, styleId: "playful", headingFont: "Poppins", bodyFont: "Nunito", ornament: "dots", radius: 20, baseSize: 12,
    palette: { primary: "#2563EB", secondary: "#16A34A", accent: "#F59E0B", background: "#FFFFFF", surface: "#EFF6FF", text: "#1E293B", muted: "#94A3B8" } } },
  { id: "corporate", name: "Corporate Pro", mood: "trustworthy navy and teal, structured", theme: { ...base, styleId: "corporate", headingFont: "Space Grotesk", bodyFont: "Inter", ornament: "band", radius: 6,
    palette: { primary: "#0B3B5C", secondary: "#1F6F8B", accent: "#14B8A6", background: "#FFFFFF", surface: "#E6F2F5", text: "#14202B", muted: "#8A9BA8" } } },
  { id: "romantic", name: "Romantic Script", mood: "wedding blush and script lettering", theme: { ...base, styleId: "romantic", headingFont: "Great Vibes", bodyFont: "Libre Baskerville", ornament: "frame", radius: 2,
    palette: { primary: "#7A4B5A", secondary: "#A77B88", accent: "#D8B4A0", background: "#FFFCFA", surface: "#F7ECE8", text: "#3B2A30", muted: "#B39CA3" } } },
  { id: "dark-luxe", name: "Midnight Luxe", mood: "dark background, gold accents, premium", theme: { ...base, styleId: "dark-luxe", headingFont: "Playfair Display", bodyFont: "DM Sans", ornament: "frame", radius: 4,
    palette: { primary: "#E9C46A", secondary: "#D4B483", accent: "#E9C46A", background: "#14161F", surface: "#1F2230", text: "#EDEBE6", muted: "#8C8A99" } } },
];

export function getPreset(id: string): StylePreset {
  return STYLE_PRESETS.find((p) => p.id === id) ?? STYLE_PRESETS[0];
}
