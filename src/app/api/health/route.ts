import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Liveness: the process answers. Restart the container when it doesn't. */
export function GET() {
  return NextResponse.json({ ok: true });
}
