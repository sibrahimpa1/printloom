import { NextResponse } from "next/server";
import { z } from "zod";
import { fail, ownedProject, readJson } from "@/lib/api";
import { allow } from "@/lib/rate-limit";
import { copyProject, getVersion } from "@/lib/versions";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await ownedProject(params);
  if (p.error) return p.error;
  const body = await readJson(req, z.object({ versionId: z.uuid().optional() }), 2_000);
  if (body.error) return body.error;
  if (!(await allow(`copy:${p.user.id}`, 60, 3600))) return fail("Too many copies in an hour.", 429);
  const version = body.data.versionId ? await getVersion(p.project.id, body.data.versionId) : null;
  if (body.data.versionId && !version) return fail("Not found", 404);
  return NextResponse.json({ id: await copyProject(p.project, version?.spec) });
}
