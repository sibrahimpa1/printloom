import { NextResponse } from "next/server";
import { db, schema } from "@/lib/db";
import { getUser } from "@/lib/auth/session";
import { getOwnedProject } from "@/lib/projects";
import { getAccount } from "@/lib/billing/entitlements";
import { can } from "@/lib/billing/plans";
import { renderPdf, renderSheetsPdf } from "@/lib/export/pdf";
import { renderDocx } from "@/lib/export/docx";
import { buildXlsx } from "@/lib/sheet/xlsx";
import type { DocSpec } from "@/lib/doc/types";
import type { SheetSpec } from "@/lib/sheet/types";
import { LAYOUT_FILE, MAX_SHEET_PAGES, TOO_MANY_PAGES, layoutOf } from "@/lib/doc/impose";
import { BusyError } from "@/lib/export/gate";
import { inlineImages, readAssetFor } from "@/lib/storage";
import { FILE_TYPES, fileSlug } from "@/lib/project-rules";
import { attachment } from "@/lib/names";
import { allow } from "@/lib/rate-limit";
import { logActivity } from "@/lib/activity";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const p = await getOwnedProject(user, (await params).id);
  if (!p || p.status !== "ready" || !p.spec) return NextResponse.json({ error: "not found" }, { status: 404 });
  const format = new URL(req.url).searchParams.get("format") as keyof typeof FILE_TYPES | null;
  if (!format || !Object.hasOwn(FILE_TYPES, format)) return NextResponse.json({ error: "Unknown format" }, { status: 400 });
  if ((format === "xlsx") !== (p.kind === "spreadsheet")) return NextResponse.json({ error: "Format not available for this product" }, { status: 400 });

  const sheets = format === "pdf" && new URL(req.url).searchParams.get("sheets") === "1" ? layoutOf(p.spec as DocSpec) : null;
  if (sheets && (p.spec as DocSpec).pages.length * sheets.copies > MAX_SHEET_PAGES) return NextResponse.json({ error: TOO_MANY_PAGES }, { status: 400 });

  // Paywall: downloads are a paid feature, enforced on the server.
  const acc = await getAccount(user);
  if (!can(acc.entitlement, "export")) {
    return NextResponse.json({ error: "Downloads are available on the Creator and Pro plans.", upgrade: "/pricing" }, { status: 402 });
  }

  if (!(await allow(`export:${user.id}`, 60, 3600))) return NextResponse.json({ error: "Too many downloads in an hour. Try again shortly." }, { status: 429 });

  let body: Uint8Array;
  try {
    if (format === "pdf") body = await (sheets ? renderSheetsPdf : renderPdf)(p.spec as DocSpec, await inlineImages(p.spec as DocSpec, user.id));
    else if (format === "docx") body = await renderDocx(p.spec as DocSpec, (id) => readAssetFor(user.id, id));
    else body = await buildXlsx(p.spec as SheetSpec);
  } catch (e) {
    if (e instanceof BusyError) return NextResponse.json({ error: e.message }, { status: 503, headers: { "retry-after": "60" } });
    console.error(`[export] ${p.id} ${format}:`, (e as Error).message);
    return NextResponse.json({ error: "The file could not be made. Your product is safe; try again." }, { status: 500 });
  }

  await db.insert(schema.exportsLog).values({ userId: user.id, projectId: p.id, format });
  await logActivity(user.id, "project.exported", { projectId: p.id, format });
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "content-type": FILE_TYPES[format],
      "content-disposition": attachment(`${fileSlug(p.title)}${sheets ? `-${LAYOUT_FILE[sheets.kind]}` : ""}.${format}`),
      "cache-control": "no-store",
    },
  });
}
