import { NextResponse } from "next/server";
import { fail, ownedProject } from "@/lib/api";
import { getVersion } from "@/lib/versions";

export async function GET(_: Request, { params }: { params: Promise<{ id: string; versionId: string }> }) {
  const p = await ownedProject(params);
  if (p.error) return p.error;
  const v = await getVersion(p.project.id, (await params).versionId);
  return v ? NextResponse.json({ spec: v.spec }) : fail("Not found", 404);
}
