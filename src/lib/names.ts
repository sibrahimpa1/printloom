/** Letters that don't come apart into a plain letter and an accent. */
const LATIN: Record<string, string> = { ø: "o", ł: "l", đ: "d", ð: "d", ß: "ss", æ: "ae", œ: "oe", þ: "th", ħ: "h", ı: "i" };

/** Lower case without Latin accents. Other alphabets keep their marks, which are part of the letter. */
export const plain = (s: string) => s.normalize("NFKD").toLowerCase().normalize("NFKD").replace(/(\p{Script=Latin})[\u0300-\u036f]+/gu, "$1").normalize("NFC");

/** Text as a file name: "Søren & Žana" → "soren-zana", "Наша кухиња" → "наша-кухиња". */
export function slugName(text: string, max: number): string {
  const s = plain(text).replace(/[øłđðßæœþħı]/g, (c) => LATIN[c]).replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+/, "");
  let out = "", bytes = 0;
  // File systems count bytes, and other alphabets take two to four for a letter.
  for (const c of [...s].slice(0, max)) { bytes += new TextEncoder().encode(c).length; if (bytes > 180) break; out += c; }
  return out.replace(/-+$/, "");
}

/** Headers are ASCII: the real name travels encoded, with a plain one beside it. */
export function attachment(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]+/g, "").replace(/^[-_\s]+/, "").replace(/["\\]/g, "");
  const safe = ascii && !ascii.startsWith(".") ? ascii : `printloom${ascii}`;
  return safe === name ? `attachment; filename="${name}"` : `attachment; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

export function attachmentName(header: string | null): string | null {
  const full = /filename\*=UTF-8''([^;]+)/.exec(header ?? "")?.[1];
  return full ? decodeURIComponent(full) : /filename="([^"]+)"/.exec(header ?? "")?.[1] ?? null;
}

/** Without the two things Postgres refuses in text: NUL, and half of an emoji. */
export const storable = <T,>(value: T): T => {
  if (typeof value === "string") return value.replaceAll("\u0000", "").toWellFormed() as T;
  if (Array.isArray(value)) return value.map(storable) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, storable(v)])) as T;
  return value;
};

export const isUuid = (id: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
