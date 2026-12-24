import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { fail } from "@/lib/api";
import { getUser } from "@/lib/auth/session";
import { cancelBatch, getBatch } from "@/lib/batches";
import { batchFile, fileType } from "@/lib/jobs/run-batch";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

/** Download a finished run. */
export async function GET(_: Request, { params }: Ctx) {
  const user = await getUser();
  if (!user) return fail("Sign in again.", 401);
  const batch = await getBatch(user.id, (await params).id);
  if (!batch || batch.status !== "done") return fail("Not found", 404);
  const path = batchFile(batch);
  const size = await stat(path).then((s) => s.size, () => null);
  if (size === null) return fail("This file is no longer available.", 410);
  return new NextResponse(Readable.toWeb(createReadStream(path)) as ReadableStream, {
    headers: {
      "content-type": batch.output === "zip" ? "application/zip" : "application/pdf",
      "content-length": String(size),
      "content-disposition": `attachment; filename="printloom-${batch.total}-copies.${fileType(batch.output)}"`,
      "cache-control": "no-store",
    },
  });
}

/** Stop a run. */
export async function DELETE(_: Request, { params }: Ctx) {
  const user = await getUser();
  if (!user) return fail("Sign in again.", 401);
  const batch = await getBatch(user.id, (await params).id);
  if (!batch) return fail("Not found", 404);
  await cancelBatch(batch.id);
  return NextResponse.json({ ok: true });
}
