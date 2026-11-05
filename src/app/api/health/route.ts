import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { features } from "@/lib/env";

export async function GET() {
  await sql`select 1`;
  return NextResponse.json({ ok: true, ai: features.aiLive ? "claude" : "demo", billing: features.stripeLive ? "stripe" : "demo", google: features.googleLive });
}
