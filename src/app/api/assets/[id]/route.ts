import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth/session";
import { readAsset } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse("unauthorized", { status: 401 });
  const a = await readAsset((await params).id).catch(() => null);
  if (!a || (a.row.userId !== user.id && user.role !== "admin")) return new NextResponse("not found", { status: 404 });
  return new NextResponse(new Uint8Array(a.data), {
    headers: {
      "content-type": a.row.mime,
      "cache-control": "private, max-age=31536000, immutable",
      // SVGs can carry scripts: never let them execute when opened directly.
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "x-content-type-options": "nosniff",
    },
  });
}
