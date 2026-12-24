import type { Theme } from "./types";
export { FONTS, fontStack } from "./fonts";

export interface StylePreset {
  id: string;
  name: string;
  mood: string;
  theme: Theme;
}

const base = { baseSize: 11, pageSize: "letter" as const, margins: "normal" as const, radius: 10 };

export const STYLE_PRESETS: StylePreset[] = [
  { id: "minimal", name: "Clean Minimal", mood: "calm, airy, lots of whitespace", theme: { ...base, styleId: "minimal", headingFont: "DM Sans", bodyFont: "Inter", ornament: "none", radius: 6,
    palette: { primary: "#111827", secondary: "#4B5563", accent: "#2563EB", background: "#FFFFFF", surface: "#F3F4F6", text: "#1F2937", muted: "#70757E" } } },
  { id: "boho", name: "Warm Boho", mood: "earthy terracotta and sand, soft and handmade", theme: { ...base, styleId: "boho", headingFont: "Fraunces", bodyFont: "Nunito", ornament: "corner",
    palette: { primary: "#9A4A2E", secondary: "#A1644A", accent: "#D9A066", background: "#FFFBF5", surface: "#F6E7D8", text: "#3D2B23", muted: "#806F64" } } },
  { id: "pastel", name: "Soft Pastel", mood: "gentle, friendly, pastel pink and lavender", theme: { ...base, styleId: "pastel", headingFont: "Poppins", bodyFont: "Nunito", ornament: "dots", radius: 16,
    palette: { primary: "#B4547C", secondary: "#756BA7", accent: "#F4A6C0", background: "#FFFAFC", surface: "#F8EAF2", text: "#3F3346", muted: "#796F7E" } } },
  { id: "modern-bold", name: "Modern Bold", mood: "confident, high contrast, energetic", theme: { ...base, styleId: "modern-bold", headingFont: "Montserrat", bodyFont: "Inter", ornament: "band", radius: 4,
    palette: { primary: "#0F172A", secondary: "#334155", accent: "#F97316", background: "#FFFFFF", surface: "#FFF1E6", text: "#0F172A", muted: "#6B7584" } } },
  { id: "elegant", name: "Elegant Classic", mood: "refined serif typography, ivory and gold", theme: { ...base, styleId: "elegant", headingFont: "Playfair Display", bodyFont: "Lora", ornament: "frame", radius: 2,
    palette: { primary: "#1E2A3A", secondary: "#5B6B7F", accent: "#B8924A", background: "#FFFDF8", surface: "#F5EFE3", text: "#2A2A2A", muted: "#79756D" } } },
  { id: "botanical", name: "Botanical Green", mood: "fresh sage greens, natural and calm", theme: { ...base, styleId: "botanical", headingFont: "DM Serif Display", bodyFont: "DM Sans", ornament: "corner",
    palette: { primary: "#2F5D46", secondary: "#557E5F", accent: "#C9A227", background: "#FBFDF9", surface: "#E8F0E6", text: "#1F2D25", muted: "#68776E" } } },
  { id: "playful", name: "Playful Kids", mood: "bright primary colours, rounded and fun", theme: { ...base, styleId: "playful", headingFont: "Poppins", bodyFont: "Nunito", ornament: "dots", radius: 20, baseSize: 12,
    palette: { primary: "#2563EB", secondary: "#12863D", accent: "#F59E0B", background: "#FFFFFF", surface: "#EFF6FF", text: "#1E293B", muted: "#6B7584" } } },
  { id: "corporate", name: "Corporate Pro", mood: "trustworthy navy and teal, structured", theme: { ...base, styleId: "corporate", headingFont: "Space Grotesk", bodyFont: "Inter", ornament: "band", radius: 6,
    palette: { primary: "#0B3B5C", secondary: "#1F6F8B", accent: "#14B8A6", background: "#FFFFFF", surface: "#E6F2F5", text: "#14202B", muted: "#697680" } } },
  { id: "romantic", name: "Romantic Script", mood: "wedding blush and script lettering", theme: { ...base, styleId: "romantic", headingFont: "Great Vibes", bodyFont: "Libre Baskerville", ornament: "frame", radius: 2,
    palette: { primary: "#7A4B5A", secondary: "#906A75", accent: "#D8B4A0", background: "#FFFCFA", surface: "#F7ECE8", text: "#3B2A30", muted: "#817075" } } },
  { id: "dark-luxe", name: "Midnight Luxe", mood: "dark background, gold accents, premium", theme: { ...base, styleId: "dark-luxe", headingFont: "Playfair Display", bodyFont: "DM Sans", ornament: "frame", radius: 4,
    palette: { primary: "#E9C46A", secondary: "#D4B483", accent: "#E9C46A", background: "#14161F", surface: "#1F2230", text: "#EDEBE6", muted: "#8C8A99" } } },
];

export function getPreset(id: string): StylePreset {
  return STYLE_PRESETS.find((p) => p.id === id) ?? STYLE_PRESETS[0];
}
