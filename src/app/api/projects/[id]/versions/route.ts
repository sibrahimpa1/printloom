import { NextResponse } from "next/server";
import { fail, ownedProject, readJson } from "@/lib/api";
import { nameSchema, TOO_MANY_NAMED } from "@/lib/project-rules";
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
  const body = await readJson(req, nameSchema, 2_000);
  if (body.error) return body.error;
  const row = await nameVersion(p.project, body.data.name);
  return row ? NextResponse.json({ version: row }) : fail(TOO_MANY_NAMED, 409);
}
