import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth/session";
import { getOwnedProject } from "@/lib/projects";
import { getAccount } from "@/lib/billing/entitlements";
import { can } from "@/lib/billing/plans";
import { buildXlsx } from "@/lib/sheet/xlsx";
import { uploadAsGoogleSheet, GoogleNotConnectedError } from "@/lib/google/drive";
import { features } from "@/lib/env";
import type { SheetSpec } from "@/lib/sheet/types";
import { logActivity } from "@/lib/activity";

export const runtime = "nodejs";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const p = await getOwnedProject(user, (await params).id);
  if (!p || p.kind !== "spreadsheet" || !p.spec) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!features.googleLive) return NextResponse.json({ error: "Google integration isn't configured on this server (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)." }, { status: 503 });
  const acc = await getAccount(user);
  if (!can(acc.entitlement, "googleSheets")) return NextResponse.json({ error: "Open in Google Sheets is available on paid plans.", upgrade: "/pricing" }, { status: 402 });
  try {
    const url = await uploadAsGoogleSheet(user.id, p.title, await buildXlsx(p.spec as SheetSpec));
    await logActivity(user.id, "project.google_sheets", { projectId: p.id });
    return NextResponse.json({ url });
  } catch (e) {
    if (e instanceof GoogleNotConnectedError) return NextResponse.json({ error: e.message, connect: `/api/google/connect?return=/app/projects/${p.id}` }, { status: 409 });
    console.error("[google sheets]", (e as Error).message);
    return NextResponse.json({ error: "Google Drive didn't accept the file. Try again in a minute." }, { status: 502 });
  }
}
