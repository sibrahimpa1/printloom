/** Identify an uploaded image from its bytes. The type the browser claims is never trusted. */
export interface ImageInfo { mime: "image/png" | "image/jpeg" | "image/gif" | "image/webp" | "image/svg+xml"; width: number | null; height: number | null }

const MAX_PIXELS = 60_000_000;

export function sniffImage(b: Buffer): ImageInfo | null {
  const info = raster(b) ?? svg(b);
  if (!info) return null;
  // A few kilobytes of PNG can unpack to gigabytes of pixels in the PDF browser.
  if (info.width && info.height && info.width * info.height > MAX_PIXELS) return null;
  return info;
}

function raster(b: Buffer): ImageInfo | null {
  if (b.length < 30) return null;
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  const head = b.toString("latin1", 0, 12);
  if (/^GIF8[79]a/.test(head)) return { mime: "image/gif", width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
  if (head.startsWith("RIFF") && head.endsWith("WEBP")) {
    const kind = b.toString("latin1", 12, 16);
    if (kind === "VP8X") return { mime: "image/webp", width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    if (kind === "VP8L") { const n = b.readUInt32LE(21); return { mime: "image/webp", width: (n & 0x3fff) + 1, height: ((n >>> 14) & 0x3fff) + 1 }; }
    if (kind === "VP8 ") return { mime: "image/webp", width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    return null;
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length; ) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1];
      if (marker === 0xff) { i++; continue; }
      // Start-of-frame markers carry the size; C4, C8 and CC are tables, not frames.
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { mime: "image/jpeg", width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}

function svg(b: Buffer): ImageInfo | null {
  const s = b.toString("utf8").replace(/^\uFEFF/, "");
  if (/<!ENTITY/i.test(s)) return null;
  const root = /^\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg\b[^>]*>/i.exec(s);
  // Vector art has no pixel size: it is sharp at any print size.
  return root ? { mime: "image/svg+xml", width: null, height: null } : null;
}
