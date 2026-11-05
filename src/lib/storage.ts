import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { env } from "./env";
import { db, schema } from "./db";
import { eq } from "drizzle-orm";

/**
 * Asset storage on local disk (a Docker volume in production). The interface is
 * small on purpose — swapping in S3/R2 means re-implementing these three calls.
 */
const root = () => resolve(env.storageDir, "assets");
const pathFor = (id: string) => {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Invalid asset id");
  return join(root(), id);
};

export const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];
export const MAX_ASSET_BYTES = 5 * 1024 * 1024;

export async function saveAsset(userId: string, data: Buffer, mime: string, name: string) {
  if (!ALLOWED_IMAGE_TYPES.includes(mime)) throw new Error("Unsupported image type");
  if (data.length > MAX_ASSET_BYTES) throw new Error("Image is larger than 5 MB");
  const [row] = await db.insert(schema.assets).values({ userId, mime, bytes: data.length, name: name.slice(0, 200) }).returning();
  await mkdir(root(), { recursive: true });
  await writeFile(pathFor(row.id), data);
  return row;
}

export async function readAsset(id: string) {
  const [row] = await db.select().from(schema.assets).where(eq(schema.assets.id, id));
  if (!row) return null;
  return { row, data: await readFile(pathFor(id)) };
}

export async function readAssetDataUri(id: string): Promise<string | null> {
  const a = await readAsset(id);
  return a ? `data:${a.row.mime};base64,${a.data.toString("base64")}` : null;
}

export async function deleteAsset(id: string) {
  await db.delete(schema.assets).where(eq(schema.assets.id, id));
  await unlink(pathFor(id)).catch(() => {});
}
