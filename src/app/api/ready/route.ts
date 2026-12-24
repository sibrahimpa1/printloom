import { NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Readiness: the database answers and is migrated. Hold traffic back when it doesn't, but don't restart. */
export async function GET() {
  try {
    await Promise.race([sql`select 1 from users limit 1`, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 3000).unref())]);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
