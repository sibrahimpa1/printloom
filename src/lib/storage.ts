import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { and, eq, inArray, or } from "drizzle-orm";
import { env } from "./env";
import { db, schema } from "./db";
import { sniffImage } from "./image";
import type { DocSpec } from "./doc/types";

/**
 * Asset storage on local disk (a Docker volume in production). The interface is
 * small on purpose: swapping in S3/R2 means re-implementing these calls.
 */
const root = () => resolve(env.storageDir, "assets");
const pathFor = (id: string) => {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Invalid asset id");
  return join(root(), id);
};

export const MAX_ASSET_BYTES = 5 * 1024 * 1024;

export class BadImageError extends Error {}

export async function saveAsset(userId: string, data: Buffer, name: string) {
  if (data.length > MAX_ASSET_BYTES) throw new BadImageError("Images must be under 5 MB.");
  const info = sniffImage(data);
  if (!info) throw new BadImageError("Use a PNG, JPG, WEBP, GIF or SVG file.");
  const [row] = await db.insert(schema.assets).values({ userId, mime: info.mime, width: info.width, height: info.height, bytes: data.length, name: name.slice(0, 200) }).returning();
  try {
    await mkdir(root(), { recursive: true });
    await writeFile(pathFor(row.id), data);
  } catch (e) {
    await db.delete(schema.assets).where(eq(schema.assets.id, row.id));
    throw e;
  }
  return row;
}

/** Read an asset on behalf of a user: their own, or one that ships with a published template. */
export async function readAssetFor(userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [row] = await db.select().from(schema.assets).where(eq(schema.assets.id, id));
  if (!row || (row.userId !== userId && !row.shared)) return null;
  const data = await readFile(pathFor(id)).catch(() => null);
  return data ? { row, data } : null;
}

export const assetIdsOf = (spec: DocSpec): string[] => [
  ...new Set(spec.pages.flatMap((p) => p.blocks).flatMap((b) => (b.type === "image" && b.assetId ? [b.assetId] : []))),
];

/** Images as data URIs, for the PDF and the server-side checks. Anything the owner may not read is left out. */
export async function inlineImages(spec: DocSpec, ownerId: string): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const id of assetIdsOf(spec)) {
    const a = await readAssetFor(ownerId, id);
    if (a) map.set(id, `data:${a.row.mime};base64,${a.data.toString("base64")}`);
  }
  return map;
}

export async function shareAssets(spec: DocSpec) {
  const ids = assetIdsOf(spec);
  if (ids.length) await db.update(schema.assets).set({ shared: true }).where(inArray(schema.assets.id, ids));
}

export async function deleteAsset(id: string) {
  await db.delete(schema.assets).where(eq(schema.assets.id, id));
  await unlink(pathFor(id)).catch(() => {});
}

/** Pixel sizes of the images a document uses, for the resolution check. */
export async function imageSizes(spec: DocSpec, userId: string): Promise<Record<string, { width: number | null; height: number | null }>> {
  const ids = assetIdsOf(spec);
  if (!ids.length) return {};
  const a = schema.assets;
  const rows = await db.select({ id: a.id, width: a.width, height: a.height }).from(a).where(and(inArray(a.id, ids), or(eq(a.userId, userId), eq(a.shared, true))));
  return Object.fromEntries(rows.map((r) => [r.id, { width: r.width, height: r.height }]));
}
