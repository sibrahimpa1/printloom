import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth/session";
import { readAssetFor } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse("unauthorized", { status: 401 });
  const a = await readAssetFor(user.id, (await params).id);
  if (!a) return new NextResponse("not found", { status: 404 });
  return new NextResponse(new Uint8Array(a.data), {
    headers: {
      "content-type": a.row.mime,
      "cache-control": "private, max-age=31536000, immutable",
      // SVGs can carry scripts: never let them execute when opened directly.
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
