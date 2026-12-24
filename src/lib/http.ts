import { timingSafeEqual } from "node:crypto";

export class BodyTooLargeError extends Error {}

/** Read a request body, giving up as soon as it passes the limit instead of buffering it all first. */
export async function readBody(req: Request, maxBytes: number): Promise<Buffer> {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) throw new BodyTooLargeError();
  if (!req.body) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new BodyTooLargeError();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/**
 * A same-site path to send someone to after signing in, or the fallback.
 * Browsers read "/\evil.com" and "/<tab>/evil.com" as another site, so the URL
 * parser decides, not a string prefix.
 */
export function safePath(input: unknown, fallback: string): string {
  if (typeof input !== "string" || !input.startsWith("/") || /[\\\u0000-\u001f]/.test(input)) return fallback;
  try {
    const u = new URL(input, "http://app.invalid");
    return u.origin === "http://app.invalid" && !input.startsWith("//") ? u.pathname + u.search + u.hash : fallback;
  } catch {
    return fallback;
  }
}

export function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** A search term as an ILIKE pattern, with the customer's own % and _ taken literally. */
export const contains = (term: string) => `%${term.slice(0, 100).replace(/[\\%_]/g, "\\$&")}%`;
