import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { getUser } from "@/lib/auth/session";
import { getOwnedProject, validateSpec } from "@/lib/projects";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const p = await getOwnedProject(user, (await params).id);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ id: p.id, status: p.status, error: p.error, title: p.title, version: p.version });
}

const patchSchema = z.object({
  version: z.number().int(),
  title: z.string().trim().min(1).max(200).optional(),
  spec: z.unknown().optional(),
  editorState: z.record(z.string(), z.unknown()).optional(),
});

/**
 * Autosave. Optimistic concurrency: the client sends the version it edited;
 * if another tab saved in between we return 409 with the latest version
 * instead of silently overwriting it.
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const p = await getOwnedProject(user, (await params).id);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (p.status !== "ready") return NextResponse.json({ error: "Project is not ready yet" }, { status: 409 });
  const raw = await req.text();
  if (raw.length > 3_000_000) return NextResponse.json({ error: "Project is too large" }, { status: 413 });
  const body = patchSchema.safeParse(JSON.parse(raw));
  if (!body.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  const { version, title, spec, editorState } = body.data;

  // Editor state (selected page, panel…) is not content: save it without bumping the version.
  if (spec === undefined && title === undefined) {
    await db.update(schema.projects).set({ editorState: editorState ?? p.editorState, lastOpenedAt: new Date() }).where(eq(schema.projects.id, p.id));
    return NextResponse.json({ version: p.version });
  }

  let validSpec: unknown = undefined;
  if (spec !== undefined) {
    try {
      validSpec = validateSpec(p.kind, spec);
    } catch {
      return NextResponse.json({ error: "Invalid document structure" }, { status: 400 });
    }
  }
  const nextTitle = title ?? (validSpec as { title?: string } | undefined)?.title ?? p.title;
  const updated = await db
    .update(schema.projects)
    .set({ ...(validSpec !== undefined ? { spec: validSpec } : {}), title: nextTitle.slice(0, 200), editorState: editorState ?? p.editorState, version: version + 1, updatedAt: new Date(), lastOpenedAt: new Date() })
    .where(and(eq(schema.projects.id, p.id), eq(schema.projects.version, version)))
    .returning({ version: schema.projects.version });
  if (!updated.length) {
    const [latest] = await db.select({ version: schema.projects.version }).from(schema.projects).where(eq(schema.projects.id, p.id));
    return NextResponse.json({ error: "conflict", version: latest?.version }, { status: 409 });
  }
  return NextResponse.json({ version: updated[0].version });
}

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const p = await getOwnedProject(user, (await params).id);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  await db.delete(schema.projects).where(eq(schema.projects.id, p.id));
  return NextResponse.json({ ok: true });
}
