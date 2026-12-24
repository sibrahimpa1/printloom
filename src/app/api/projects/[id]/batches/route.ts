import { NextResponse } from "next/server";
import { fail, ownedProject, readJson } from "@/lib/api";
import { BatchError, batchRequest, listBatches, startBatch } from "@/lib/batches";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  const p = await ownedProject(params);
  if (p.error) return p.error;
  return NextResponse.json({ batches: await listBatches(p.user.id, p.project.id) });
}

export async function POST(req: Request, { params }: Ctx) {
  const p = await ownedProject(params);
  if (p.error) return p.error;
  if (p.project.kind !== "document") return fail("Only documents can be personalised.", 400);
  const body = await readJson(req, batchRequest, 4_000_000);
  if (body.error) return body.error;
  try {
    return NextResponse.json({ id: await startBatch(p.user, p.project, body.data) });
  } catch (e) {
    if (e instanceof BatchError) return fail(e.message, e.status, e.upgrade ? { upgrade: e.upgrade } : {});
    throw e;
  }
}
