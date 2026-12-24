import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth/session";
import { BodyTooLargeError, readBody } from "@/lib/http";
import { allow } from "@/lib/rate-limit";
import { MAX_ASSET_BYTES, TOO_BIG } from "@/lib/image";
import { BadImageError, saveAsset } from "@/lib/storage";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in again to upload." }, { status: 401 });
  if (!(await allow(`upload:${user.id}`, 60, 3600))) return NextResponse.json({ error: "Too many uploads. Try again in an hour." }, { status: 429 });
  try {
    const raw = await readBody(req, MAX_ASSET_BYTES + 64 * 1024);
    const form = await new Response(new Uint8Array(raw), { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "No file" }, { status: 400 });
    const row = await saveAsset(user.id, Buffer.from(await file.arrayBuffer()), file.name);
    return NextResponse.json({ id: row.id, width: row.width, height: row.height });
  } catch (e) {
    if (e instanceof BodyTooLargeError) return NextResponse.json({ error: TOO_BIG }, { status: 413 });
    if (e instanceof BadImageError) return NextResponse.json({ error: e.message }, { status: 415 });
    throw e;
  }
}
