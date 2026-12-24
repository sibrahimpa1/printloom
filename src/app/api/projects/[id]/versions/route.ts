import { NextResponse } from "next/server";
import { z } from "zod";
import { fail, ownedProject, readJson } from "@/lib/api";
import { listVersions, nameVersion } from "@/lib/versions";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  const p = await ownedProject(params);
  if (p.error) return p.error;
  return NextResponse.json({ versions: await listVersions(p.project.id) });
}

export async function POST(req: Request, { params }: Ctx) {
  const p = await ownedProject(params);
  if (p.error) return p.error;
  const body = await readJson(req, z.object({ name: z.string().trim().min(1).max(80) }), 2_000);
  if (body.error) return body.error;
  const row = await nameVersion(p.project, body.data.name);
  return row ? NextResponse.json({ version: row }) : fail("This product has 60 named versions already.", 409);
}
