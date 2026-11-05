import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth/session";
import { saveAsset, ALLOWED_IMAGE_TYPES, MAX_ASSET_BYTES } from "@/lib/storage";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No file" }, { status: 400 });
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) return NextResponse.json({ error: "Use PNG, JPG, WEBP, GIF or SVG." }, { status: 415 });
  if (file.size > MAX_ASSET_BYTES) return NextResponse.json({ error: "Images must be under 5 MB." }, { status: 413 });
  const row = await saveAsset(user.id, Buffer.from(await file.arrayBuffer()), file.type, file.name);
  return NextResponse.json({ id: row.id, url: `/api/assets/${row.id}` });
}
