import { NextResponse } from "next/server";
import { and, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { getUser } from "@/lib/auth/session";
import { BodyTooLargeError, readBody } from "@/lib/http";
import { autoSnapshot } from "@/lib/versions";
import { editorStateSchema, getOwnedProject, validateSpec } from "@/lib/projects";

const MAX_BODY = 3_000_000;

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const p = await getOwnedProject(user, (await params).id);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ id: p.id, status: p.status, error: p.error, title: p.title, version: p.version });
}

const patchSchema = z.object({
  version: z.number().int().min(1),
  title: z.string().trim().min(1).max(200).optional(),
  spec: z.unknown().optional(),
  editorState: editorStateSchema.optional(),
});

/**
 * Autosave. Optimistic concurrency: the client sends the version it edited;
 * if another tab saved in between we return 409 with the latest version
 * and its content instead of silently overwriting it.
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const p = await getOwnedProject(user, (await params).id);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (p.status !== "ready") return NextResponse.json({ error: "Project is not ready yet" }, { status: 423 });
  let json: unknown;
  try {
    json = JSON.parse((await readBody(req, MAX_BODY)).toString("utf8"));
  } catch (e) {
    if (e instanceof BodyTooLargeError) return NextResponse.json({ error: "Project is too large" }, { status: 413 });
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  const body = patchSchema.safeParse(json);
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
    } catch (e) {
      const issue = e instanceof z.ZodError ? e.issues[0] : null;
      return NextResponse.json({ error: "Invalid document structure", at: issue?.path.join("."), reason: issue?.message }, { status: 400 });
    }
  }
  const nextTitle = title ?? (validSpec as { title?: string } | undefined)?.title ?? p.title;
  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(schema.projects)
      .set({ ...(validSpec !== undefined ? { spec: validSpec } : {}), title: nextTitle.slice(0, 200), editorState: editorState ?? p.editorState, version: version + 1, updatedAt: new Date(), lastOpenedAt: new Date() })
      .where(and(eq(schema.projects.id, p.id), eq(schema.projects.version, version)))
      .returning({ version: schema.projects.version });
    // `p` was read before the update; its version matching means nobody saved in between.
    if (rows.length && validSpec !== undefined && p.version === version) await autoSnapshot(tx, p);
    return rows;
  });
  if (!updated.length) {
    // The other tab's work goes back with the refusal, so the editor can merge the two.
    const [latest] = await db.select({ version: schema.projects.version, spec: schema.projects.spec }).from(schema.projects).where(eq(schema.projects.id, p.id));
    return NextResponse.json({ error: "conflict", version: latest?.version, spec: latest?.spec }, { status: 409 });
  }
  return NextResponse.json({ version: updated[0].version });
}

/** Deleting moves a product to the bin; POST ?restore=1 brings it back. The worker empties the bin after 30 days. */
export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const p = await getOwnedProject(user, (await params).id);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  await db.update(schema.projects).set({ deletedAt: new Date() }).where(eq(schema.projects.id, p.id));
  return NextResponse.json({ ok: true });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  if (new URL(req.url).searchParams.get("restore") !== "1" || !z.uuid().safeParse(id).success) return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const back = await db.update(schema.projects).set({ deletedAt: null }).where(and(eq(schema.projects.id, id), eq(schema.projects.userId, user.id), isNotNull(schema.projects.deletedAt))).returning({ id: schema.projects.id });
  return back.length ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not found" }, { status: 404 });
}
