/** Identify an uploaded image from its bytes. The type the browser claims is never trusted. */
export interface ImageInfo { mime: "image/png" | "image/jpeg" | "image/gif" | "image/webp" | "image/svg+xml"; width: number | null; height: number | null }

export const MAX_ASSET_BYTES = 5 * 1024 * 1024;
export const TOO_BIG = "Images must be under 5 MB.";
export const NOT_AN_IMAGE = "Use a PNG, JPG, WEBP, GIF or SVG file.";
const MAX_PIXELS = 60_000_000;

export function sniffImage(b: Uint8Array): ImageInfo | null {
  const info = raster(b) ?? svg(b);
  if (!info) return null;
  // A few kilobytes of PNG can unpack to gigabytes of pixels in the PDF browser.
  if (info.width && info.height && info.width * info.height > MAX_PIXELS) return null;
  return info;
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function raster(b: Uint8Array): ImageInfo | null {
  if (b.length < 30) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  const le24 = (at: number) => v.getUint16(at, true) + (b[at + 2] << 16);
  if (PNG.every((x, i) => b[i] === x)) return { mime: "image/png", width: v.getUint32(16), height: v.getUint32(20) };
  const head = text(0, 12);
  if (/^GIF8[79]a/.test(head)) return { mime: "image/gif", width: v.getUint16(6, true), height: v.getUint16(8, true) };
  if (head.startsWith("RIFF") && head.endsWith("WEBP")) {
    const kind = text(12, 16);
    if (kind === "VP8X") return { mime: "image/webp", width: 1 + le24(24), height: 1 + le24(27) };
    if (kind === "VP8L") { const n = v.getUint32(21, true); return { mime: "image/webp", width: (n & 0x3fff) + 1, height: ((n >>> 14) & 0x3fff) + 1 }; }
    if (kind === "VP8 ") return { mime: "image/webp", width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff };
    return null;
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length; ) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1];
      if (marker === 0xff) { i++; continue; }
      // Start-of-frame markers carry the size; C4, C8 and CC are tables, not frames.
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { mime: "image/jpeg", width: v.getUint16(i + 7), height: v.getUint16(i + 5) };
      i += 2 + v.getUint16(i + 2);
    }
  }
  return null;
}

function svg(b: Uint8Array): ImageInfo | null {
  const s = new TextDecoder().decode(b); // drops a byte order mark
  if (/<!ENTITY/i.test(s)) return null;
  const root = /^\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg\b[^>]*>/i.exec(s);
  // Vector art has no pixel size: it is sharp at any print size.
  return root ? { mime: "image/svg+xml", width: null, height: null } : null;
}
