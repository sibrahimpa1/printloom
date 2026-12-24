import { z } from "zod";
import { sampleDocument, sampleSpreadsheet } from "../src/lib/ai/sample";
import { readBrief } from "../src/lib/ai/brief";
import type { TemplateSeed } from "../src/lib/demo-data";
import type { DocSpec } from "../src/lib/doc/types";
import { MAX_ASSET_BYTES, NOT_AN_IMAGE, TOO_BIG, sniffImage } from "../src/lib/image";
import { AUTO_EVERY_MINUTES, FILE_TYPES, KEEP_AUTOMATIC, MAX_NAMED, MAX_SPEC_BYTES, TOO_MANY_NAMED, copyTitle, fileSlug, nameSchema, patchSchema, refusedSpec, savedTitle, validateSpec } from "../src/lib/project-rules";
import { attachment, storable } from "../src/lib/names";
import type { SheetSpec } from "../src/lib/sheet/types";
import type { Asset, Project, Store, Version } from "./store";

/**
 * The API routes the editors call, answered from the browser's own storage. Limits, checks and file
 * makers are the app's; tests/demo-contract.db.test.ts sends the same requests to the real routes.
 */
const reply = (body: object, status = 200) => Response.json(body, { status });
const fail = (error: string, status: number) => reply({ error }, status);
const newest = (a: Version, b: Version) => b.createdAt.getTime() - a.createdAt.getTime();

/** Read, decide and write as one step, across tabs where the browser can. */
let queue: Promise<unknown> = Promise.resolve();
function alone<T>(work: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks) return navigator.locks.request("printloom-demo", work) as Promise<T>;
  const next = queue.then(work, work);
  queue = next.catch(() => {});
  return next;
}

/** `onImage` hears of every new upload, so its address is ready before the page that shows it is drawn. */
export function createApi(store: Store, onImage: (a: Asset) => void = () => {}) {
  let last = 0;
  /** Later rows always sort later, even within one millisecond. */
  const now = () => new Date((last = Math.max(Date.now(), last + 1)));
  const versionsOf = async (projectId: string) => (await store.all("versions")).filter((v) => v.projectId === projectId).sort(newest);
  const live = async (id: string) => { const p = await store.get("projects", id); return p && !p.deletedAt ? p : null; };

  async function add(row: Pick<Project, "kind" | "categorySlug" | "title" | "spec">): Promise<string> {
    const id = crypto.randomUUID();
    await store.put("projects", { kind: row.kind, categorySlug: row.categorySlug, title: row.title, spec: row.spec, id, status: "ready", version: 1, editorState: null, updatedAt: now(), deletedAt: null });
    return id;
  }

  async function snapshot(p: Project) {
    const kept = await versionsOf(p.id);
    if (kept[0] && kept[0].createdAt.getTime() > Date.now() - AUTO_EVERY_MINUTES * 60_000) return;
    await store.put("versions", { id: crypto.randomUUID(), projectId: p.id, number: p.version, name: null, spec: p.spec, createdAt: now() });
    for (const old of kept.filter((v) => !v.name).slice(KEEP_AUTOMATIC - 1)) await store.remove("versions", old.id);
  }

  async function save(p: Project, text: string) {
    if (new TextEncoder().encode(text).length > MAX_SPEC_BYTES) return fail("Project is too large", 413);
    const body = patchSchema.safeParse(parse(text));
    if (!body.success) return fail("Invalid payload", 400);
    const { version, title, spec, editorState = p.editorState } = body.data;
    if (spec === undefined && title === undefined) {
      await store.put("projects", { ...p, editorState });
      return reply({ version: p.version });
    }
    let valid: Project["spec"] | undefined;
    try {
      if (spec !== undefined) valid = validateSpec(p.kind, spec);
    } catch (e) {
      return reply(refusedSpec(e), 400);
    }
    if (version !== p.version) return reply({ error: "conflict", version: p.version, spec: p.spec }, 409);
    if (valid) await snapshot(p);
    await store.put("projects", { ...p, spec: valid ?? p.spec, title: savedTitle(title, valid, p.title), editorState, version: version + 1, updatedAt: now() });
    return reply({ version: version + 1 });
  }

  async function name(p: Project, text: string) {
    const body = read(nameSchema, text);
    if (body.error) return body.error;
    if ((await versionsOf(p.id)).filter((v) => v.name).length >= MAX_NAMED) return fail(TOO_MANY_NAMED, 409);
    const row: Version = { id: crypto.randomUUID(), projectId: p.id, number: p.version, name: body.data.name, spec: p.spec, createdAt: now() };
    await store.put("versions", row);
    return reply({ version: listed(row) });
  }

  async function copy(p: Project, text: string) {
    const body = read(z.object({ versionId: z.uuid().optional() }), text);
    if (body.error) return body.error;
    const { versionId } = body.data;
    const from = versionId ? await store.get("versions", versionId) : null;
    if (versionId && from?.projectId !== p.id) return fail("Not found", 404);
    const title = copyTitle(p.title);
    return reply({ id: await add({ ...p, title, spec: { ...(from ?? p).spec, title } }) });
  }

  /** Word and Excel files come from the app's own makers, loaded when they are first needed. */
  async function file(p: Project, format: string | null) {
    if (!format || !Object.hasOwn(FILE_TYPES, format)) return fail("Unknown format", 400);
    if (format === "pdf" || (format === "xlsx") !== (p.kind === "spreadsheet")) return fail("Format not available for this product", 400);
    const data = format === "xlsx"
      ? await (await import("../src/lib/sheet/xlsx")).buildXlsx(p.spec as SheetSpec)
      : await (await import("../src/lib/export/docx")).renderDocx(p.spec as DocSpec, async (id) => (await store.get("assets", id)) ?? null);
    return new Response(new Uint8Array(data), { headers: { "content-type": FILE_TYPES[format as "docx"], "content-disposition": attachment(`${fileSlug(p.title)}.${format}`) } });
  }

  async function upload(req: Request) {
    const file = (await req.formData().catch(() => null))?.get("file");
    if (!(file instanceof File)) return fail("No file", 400);
    if (file.size > MAX_ASSET_BYTES) return fail(TOO_BIG, file.size > MAX_ASSET_BYTES + 64 * 1024 ? 413 : 415);
    const data = new Uint8Array(await file.arrayBuffer()), info = sniffImage(data);
    if (!info) return fail(NOT_AN_IMAGE, 415);
    const asset = { id: crypto.randomUUID(), ...info, data };
    await store.put("assets", asset);
    onImage(asset);
    return reply({ id: asset.id, width: info.width, height: info.height });
  }

  async function answer(req: Request): Promise<Response> {
    const url = new URL(req.url), [, , what, id, part, item] = url.pathname.split("/"), route = `${req.method} ${[what, id && "id", part, item && "id"].filter(Boolean).join("/")}`;
    if (route === "POST assets") return upload(req);
    if (what !== "projects" || !id) return fail("Not found", 404);
    if (route === "POST projects/id") {
      if (url.searchParams.get("restore") !== "1") return fail("Unknown action", 400);
      const gone = await store.get("projects", id);
      if (!gone?.deletedAt) return fail("not found", 404);
      await store.put("projects", { ...gone, deletedAt: null });
      return reply({ ok: true });
    }
    const p = await live(id);
    if (!p) return fail(part && part !== "export" ? "Not found" : "not found", 404);
    switch (route) {
      case "GET projects/id": return reply({ id: p.id, status: p.status, error: null, title: p.title, version: p.version });
      case "PATCH projects/id": return save(p, await req.text());
      case "DELETE projects/id": await store.put("projects", { ...p, deletedAt: now() }); return reply({ ok: true });
      case "GET projects/id/versions": return reply({ versions: (await versionsOf(id)).slice(0, 100).map(listed) });
      case "POST projects/id/versions": return name(p, await req.text());
      case "GET projects/id/versions/id": { const v = await store.get("versions", item); return v?.projectId === id ? reply({ spec: v.spec }) : fail("Not found", 404); }
      case "POST projects/id/copy": return copy(p, await req.text());
      case "GET projects/id/batches": return reply({ batches: [] }); // copies go straight to the print dialog
      case "GET projects/id/export": return file(p, url.searchParams.get("format"));
      default: return fail("Not found", 404);
    }
  }

  return {
    /** Files take a while to make and change nothing, so they don't hold up saving. */
    fetch: (req: Request) => (new URL(req.url).pathname.endsWith("/export") ? answer(req) : alone(() => answer(req))),
    project: live,
    async products({ q, kind }: { q: string; kind: string }) {
      const all = (await store.all("projects")).filter((p) => !p.deletedAt).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
      return { all: all.length, rows: all.filter((p) => (!kind || p.kind === kind) && p.title.toLowerCase().includes(q.toLowerCase())) };
    },
    /** A brief becomes the built-in sample for that kind of product, exactly as on a server without a model. */
    make(input: unknown) {
      const { params, category } = readBrief(input);
      const spec = params.kind === "spreadsheet" ? sampleSpreadsheet(params) : sampleDocument(params);
      return add({ kind: params.kind, categorySlug: category.slug, title: spec.title.slice(0, 200), spec });
    },
    useTemplate: (t: TemplateSeed) => add(t),
  };
}
export type Api = ReturnType<typeof createApi>;

const listed = ({ id, name, number, createdAt }: Version) => ({ id, name, number, createdAt });
function parse(text: string): unknown {
  try { return JSON.parse(text); } catch { return undefined; }
}
function read<T>(schema: z.ZodType<T>, text: string): { data: T; error?: undefined } | { error: Response } {
  const json = storable(parse(text)), body = schema.safeParse(json);
  return body.success ? { data: body.data } : { error: fail(json === undefined ? "Invalid request" : body.error.issues[0].message, 400) };
}
