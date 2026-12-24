import { createHash, randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { closeBrowser } from "@/lib/export/pdf";

const jar = { token: "" };
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (jar.token ? { value: jar.token } : undefined), set: () => {}, delete: () => {} }),
  headers: async () => new Headers(),
}));

import { db, schema, sql } from "@/lib/db";
import { startDemoSubscription } from "@/lib/billing/demo";
import { MAX_NAMED } from "@/lib/project-rules";
import { templateLibrary } from "@/lib/demo-data";
import * as project from "@/app/api/projects/[id]/route";
import * as versions from "@/app/api/projects/[id]/versions/route";
import * as version from "@/app/api/projects/[id]/versions/[versionId]/route";
import * as copy from "@/app/api/projects/[id]/copy/route";
import * as batches from "@/app/api/projects/[id]/batches/route";
import * as exporting from "@/app/api/projects/[id]/export/route";
import * as assets from "@/app/api/assets/route";
import { attachmentName } from "@/lib/names";
import type { DocSpec } from "@/lib/doc/types";
import type { SheetSpec } from "@/lib/sheet/types";
import { createApi } from "../demo/api";
import { memoryStore } from "../demo/store";
import { databaseUp, doc, dropUser, makeUser, chromeUp } from "./helpers";

/** The static demo answers the editors' API calls itself. Everything it says has to be what the server would say. */
let up = false;
let userId = "";
beforeAll(async () => {
  up = await databaseUp();
  if (!up) return;
  userId = (await makeUser()).id;
  await startDemoSubscription(userId, "creator", "year");
  jar.token = randomBytes(32).toString("base64url");
  await db.insert(schema.sessions).values({ id: createHash("sha256").update(jar.token).digest("hex"), userId, expiresAt: new Date(Date.now() + 600_000) });
});
afterAll(async () => {
  await closeBrowser();
  if (up) await dropUser(userId);
  await sql.end({ timeout: 2 });
});

type Handler = (req: Request, ctx: { params: Promise<never> }) => Promise<Response>;
const ROUTES: [RegExp, Record<string, unknown>][] = [
  [/^\/api\/assets$/, assets], [/^\/api\/projects\/([^/]+)$/, project], [/^\/api\/projects\/([^/]+)\/versions$/, versions], [/^\/api\/projects\/([^/]+)\/versions\/([^/]+)$/, version],
  [/^\/api\/projects\/([^/]+)\/copy$/, copy], [/^\/api\/projects\/([^/]+)\/batches$/, batches], [/^\/api\/projects\/([^/]+)\/export$/, exporting],
];
async function server(req: Request): Promise<Response> {
  const path = new URL(req.url).pathname;
  for (const [route, handlers] of ROUTES) {
    const m = route.exec(path);
    if (m) return (handlers[req.method] as Handler)(req, { params: Promise.resolve({ id: m[1], versionId: m[2] } as never) });
  }
  throw new Error(`No route for ${path}`);
}

/** The same product on the server and in the demo, and a way to ask both the same thing. */
async function pair(spec: DocSpec | SheetSpec) {
  const id = randomUUID(), row = { id, kind: spec.kind, categorySlug: spec.category, title: spec.title, status: "ready" as const, spec };
  await db.insert(schema.projects).values({ ...row, userId });
  const store = memoryStore();
  await store.put("projects", { ...row, version: 1, editorState: null, updatedAt: new Date(), deletedAt: null });
  const demo = createApi(store);
  const names: [Map<string, string>, Map<string, string>] = [new Map(), new Map()];
  /** Ids and times differ by nature: ids are numbered in order of appearance, times only have to be times. */
  const plain = (value: unknown, side: 0 | 1) => JSON.parse(JSON.stringify(value), (key, v) => {
    if (key === "createdAt") return Number.isNaN(Date.parse(v)) ? v : "time";
    if (typeof v !== "string" || !/^[0-9a-f-]{36}$/.test(v)) return v;
    if (!names[side].has(v)) names[side].set(v, `id ${names[side].size}`);
    return names[side].get(v);
  });
  const send = (method: string, path = "", body?: unknown) => (at: string) => new Request(`http://localhost/api/projects/${at}${path}`, { method, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
  const both = async (what: string, make: (at: string, side: 0 | 1) => Request, at = id) => {
    const [s, d] = [await server(make(at, 0)), await demo.fetch(make(at, 1))];
    const [sj, dj] = [await s.json(), await d.json()];
    expect({ what, status: d.status, body: plain(dj, 1) }).toEqual({ what, status: s.status, body: plain(sj, 0) });
    return [sj, dj, s.status] as const;
  };
  return { id, demo, both, send };
}

/** Save times and the random ids Excel wants for data bars. */
const VARIES = /\d{4}-\d\d-\d\dT[\d:.]+Z|\{[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}\}/g;

const parts = async (r: Response) => {
  const zip = await JSZip.loadAsync(await r.arrayBuffer());
  const out: Record<string, string> = {};
  for (const [name, f] of Object.entries(zip.files)) if (!f.dir) out[name] = (await f.async("string")).replace(VARIES, "x");
  return out;
};

describe("the demo's stand-in for the API", () => {
  it("saves, refuses and reports conflicts like the server", async (c) => {
    if (!up) c.skip();
    const { both, send } = await pair(doc());
    const next = doc([{ id: "a", type: "paragraph", text: "Changed" }], { title: "Renamed" });
    const said: unknown[] = [];
    const say = async (what: string, ...x: Parameters<typeof send>) => said.push(`${what}: ${(await both(what, send(...x)))[2]}`);
    await say("read", "GET");
    await say("position only", "PATCH", "", { version: 1, editorState: { mode: "check" } });
    await say("save", "PATCH", "", { version: 1, spec: next });
    await say("stale save", "PATCH", "", { version: 1, spec: doc() });
    await say("title only", "PATCH", "", { version: 2, title: "  Spaced  " });
    await say("bad spec", "PATCH", "", { version: 3, spec: { ...next, pages: [] } });
    await say("wrong kind", "PATCH", "", { version: 3, spec: { kind: "spreadsheet" } });
    await say("bad position", "PATCH", "", { version: 3, editorState: { mode: { deep: 1 } } });
    await say("not JSON", "PATCH", "", "{");
    await say("too large", "PATCH", "", { version: 3, title: "x".repeat(3_000_001) });
    await say("what a database can't hold", "PATCH", "", { version: 3, spec: doc([{ id: "a", type: "paragraph", text: "A\u0000B \ud83d" }], { title: "" }), editorState: { mode: "\u0000edit" } });
    await say("read again", "GET");
    await say("history", "GET", "/versions");
    expect(said).toEqual(["read: 200", "position only: 200", "save: 200", "stale save: 409", "title only: 200", "bad spec: 400", "wrong kind: 400", "bad position: 400", "not JSON: 400", "too large: 413", "what a database can't hold: 200", "read again: 200", "history: 200"]);
  });

  it("names, opens and copies versions like the server", async (c) => {
    if (!up) c.skip();
    const { both, send, id } = await pair(doc());
    const named = await both("name", send("POST", "/versions", { name: " For Ines " }));
    await both("save", send("PATCH", "", { version: 1, spec: doc([], { title: "Later" }) }));
    await both("no name", send("POST", "/versions", { name: " " }));
    await both("name is not JSON", send("POST", "/versions", "nope"));
    await both("list", send("GET", "/versions"));
    const of = (side: 0 | 1) => (named[side] as { version: { id: string } }).version.id;
    await both("open", (at, side) => send("GET", `/versions/${of(side)}`)(at));
    await both("open a missing one", send("GET", `/versions/${randomUUID()}`));
    const copied = await both("copy the version", (at, side) => send("POST", "/copy", { versionId: of(side) })(at));
    await both("copy a missing one", send("POST", "/copy", { versionId: randomUUID() }));
    await both("copy a bad one", send("POST", "/copy", { versionId: "x" }));
    await both("the copy", (_, side) => send("GET")((copied[side] as { id: string }).id), id);
    await both("no runs yet", send("GET", "/batches"));
    for (let i = 0; i < MAX_NAMED - 1; i++) await both("fill up", send("POST", "/versions", { name: `v${i}` }));
    expect((await both("one too many", send("POST", "/versions", { name: "last" })))[2]).toBe(409);
  });

  it("deletes and restores like the server", async (c) => {
    if (!up) c.skip();
    const { both, send } = await pair(doc());
    const said: unknown[] = [];
    for (const [method, path] of [["POST", "?restore=1"], ["POST", ""], ["DELETE", ""], ["GET", ""], ["DELETE", ""], ["GET", "/versions"], ["GET", "/export?format=docx"], ["POST", "?restore=1"], ["GET", ""]]) said.push((await both(`${method} ${path}`, send(method, path)))[2]);
    expect(said).toEqual([404, 400, 200, 404, 404, 404, 404, 200, 200]);
  });

  it("takes the same images", async (c) => {
    if (!up) c.skip();
    const { both } = await pair(doc());
    const png = Buffer.alloc(40);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    png.writeUInt32BE(640, 16);
    png.writeUInt32BE(480, 20);
    const upload = (data: Uint8Array | null) => () => {
      const form = new FormData();
      if (data) form.append("file", new File([new Uint8Array(data)], "a.png", { type: "image/png" }));
      return new Request("http://localhost/api/assets", { method: "POST", body: form });
    };
    const said: unknown[] = [];
    for (const [what, data] of [["png", png], ["page", Buffer.from("<html>".repeat(20))], ["svg", Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")], ["too big", Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024)])], ["far too big", Buffer.concat([png, Buffer.alloc(6 * 1024 * 1024)])], ["none", null]] as const) said.push((await both(what, upload(data)))[2]);
    expect(said).toEqual([200, 415, 200, 415, 413, 400]);
  });

  it("answers a made-up address and a title in another alphabet like the server", async (c) => {
    if (!up) c.skip();
    const { both, send, demo, id } = await pair(doc([], { title: "Наша кухиња" }));
    expect((await both("made-up id", send("GET"), "-".repeat(36) as typeof id))[2]).toBe(404);
    const ask = send("GET", "/export?format=docx");
    const names = [await server(ask(id)), await demo.fetch(ask(id))].map((r) => r.headers.get("content-disposition"));
    expect(names[1]).toBe(names[0]);
    expect(attachmentName(names[0])).toBe("наша-кухиња.docx");
  });

  it("downloads shared sheets from the server, and refuses more pages than a printer should get", async (c) => {
    if (!up || !chromeUp()) c.skip();
    const print = (copies: number) => ({ target: "home" as const, bleed: false, marks: false, layout: { kind: "booklet" as const, paper: "same" as const, sides: 2 as const, copies } });
    const page = (id: string) => ({ id, layout: "standard" as const, blocks: [] });
    const { id, send } = await pair(doc([], { title: "Zine", print: print(3), pages: ["a", "b", "c", "d", "e"].map(page) }));
    const res = await server(send("GET", "/export?format=pdf&sheets=1")(id));
    expect(attachmentName(res.headers.get("content-disposition"))).toBe("zine-booklet.pdf");
    expect((await PDFDocument.load(await res.arrayBuffer())).getPageCount()).toBe(12);
    const big = await pair(doc([], { print: print(500), pages: Array.from({ length: 9 }, (_, i) => page(`p${i}`)) }));
    expect((await server(big.send("GET", "/export?format=pdf&sheets=1")(big.id))).status).toBe(400);
  });

  it("makes the same Word and Excel files", async (c) => {
    if (!up) c.skip();
    const library = templateLibrary();
    for (const [slug, format, other] of [["self-care-workbook", "docx", "xlsx"], ["shop-dashboard-sheet", "xlsx", "docx"]]) {
      const { both, send, demo, id } = await pair(library.find((t) => t.slug === slug)!.spec);
      const ask = send("GET", `/export?format=${format}`);
      const [s, d] = [await server(ask(id)), await demo.fetch(ask(id))];
      expect([d.status, d.headers.get("content-type"), d.headers.get("content-disposition")]).toEqual([200, s.headers.get("content-type"), s.headers.get("content-disposition")]);
      expect(await parts(d)).toEqual(await parts(s));
      await both("wrong format", send("GET", `/export?format=${other}`));
      await both("unknown format", send("GET", "/export?format=exe"));
    }
  });
});
