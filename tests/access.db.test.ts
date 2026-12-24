import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

const jar = { token: "" };
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (jar.token ? { value: jar.token } : undefined), set: () => {}, delete: () => {} }),
  headers: async () => new Headers(),
}));

import { db, schema, sql } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { changePasswordAction } from "@/app/app/account/actions";
import * as project from "@/app/api/projects/[id]/route";
import * as versions from "@/app/api/projects/[id]/versions/route";
import * as version from "@/app/api/projects/[id]/versions/[versionId]/route";
import * as copy from "@/app/api/projects/[id]/copy/route";
import * as batches from "@/app/api/projects/[id]/batches/route";
import * as batch from "@/app/api/batches/[id]/route";
import * as exporting from "@/app/api/projects/[id]/export/route";
import * as asset from "@/app/api/assets/[id]/route";
import { databaseUp, doc, dropUser, makeUser } from "./helpers";

let up = false;
let owner: Awaited<ReturnType<typeof makeUser>>, other: typeof owner;
let id: string, versionId: string, batchId: string, assetId: string;

async function login(userId: string) {
  const token = randomBytes(32).toString("base64url");
  await db.insert(schema.sessions).values({ id: createHash("sha256").update(token).digest("hex"), userId, expiresAt: new Date(Date.now() + 60_000) });
  return token;
}
const sessionsOf = async (userId: string) => (await db.select().from(schema.sessions).where(eq(schema.sessions.userId, userId))).length;

beforeAll(async () => {
  up = await databaseUp();
  if (!up) return;
  [owner, other] = [await makeUser(), await makeUser({ passwordHash: await hashPassword("first-password-1") })];
  [{ id }] = await db.insert(schema.projects).values({ userId: owner.id, kind: "document", categorySlug: "ebook", title: "Private", spec: doc(), status: "ready" }).returning();
  [{ id: versionId }] = await db.insert(schema.projectVersions).values({ projectId: id, number: 1, spec: doc() }).returning();
  [{ id: batchId }] = await db.insert(schema.batches).values({ projectId: id, userId: owner.id, spec: doc(), total: 1, output: "zip", status: "done" }).returning();
  [{ id: assetId }] = await db.insert(schema.assets).values({ userId: owner.id, mime: "image/png", bytes: 1 }).returning();
});
afterAll(async () => {
  if (up) { await dropUser(owner.id); await dropUser(other.id); }
  await sql.end({ timeout: 2 });
});
beforeEach(() => { jar.token = ""; });

const ctx = (x: string) => ({ params: Promise.resolve({ id: x }) });
const send = (method: string, body?: unknown) => new Request("http://localhost/x?format=pdf&restore=1", { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const calls = (): [string, () => Promise<Response>][] => [
  ["read a product", () => project.GET(send("GET"), ctx(id))],
  ["save a product", () => project.PATCH(send("PATCH", { spec: doc(), version: 1 }), ctx(id))],
  ["restore a product", () => project.POST(send("POST"), ctx(id))],
  ["list versions", () => versions.GET(send("GET"), ctx(id))],
  ["name a version", () => versions.POST(send("POST", { name: "Mine" }), ctx(id))],
  ["read a version", () => version.GET(send("GET"), { params: Promise.resolve({ id, versionId }) })],
  ["copy a product", () => copy.POST(send("POST", {}), ctx(id))],
  ["list runs", () => batches.GET(send("GET"), ctx(id))],
  ["start a run", () => batches.POST(send("POST", { rows: [{}], pattern: "a", output: "zip" }), ctx(id))],
  ["download a run", () => batch.GET(send("GET"), ctx(batchId))],
  ["cancel a run", () => batch.DELETE(send("DELETE"), ctx(batchId))],
  ["download a product", () => exporting.GET(send("GET"), ctx(id))],
  ["open an image", () => asset.GET(send("GET"), ctx(assetId))],
  ["delete a product", () => project.DELETE(send("DELETE"), ctx(id))],
];

describe("other people's work", () => {
  it("is not there for another customer, in any route", async (c) => {
    if (!up) c.skip();
    jar.token = await login(other.id);
    const got = [];
    for (const [name, call] of calls()) got.push(`${name}: ${(await call()).status}`);
    expect(got).toEqual(calls().map(([name]) => `${name}: 404`));
    const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, id));
    expect([p.deletedAt, p.version]).toEqual([null, 1]);
  });

  it("is there for its owner", async (c) => {
    if (!up) c.skip();
    jar.token = await login(owner.id);
    const read = calls().filter(([name]) => /^(read|list)/.test(name));
    for (const [name, call] of read) expect([name, (await call()).status]).toEqual([name, 200]);
  });

  it("asks for a login first", async (c) => {
    if (!up) c.skip();
    const got = [];
    for (const [name, call] of calls()) got.push(`${name}: ${(await call()).status}`);
    expect(got).toEqual(calls().map(([name]) => `${name}: 401`));
  });
});

describe("changing a password", () => {
  const form = (current: string, next: string) => { const f = new FormData(); f.set("current", current); f.set("next", next); return f; };
  it("needs the old one and signs out every other device", async (c) => {
    if (!up) c.skip();
    await login(other.id);
    jar.token = await login(other.id);
    expect(await changePasswordAction({}, form("wrong", "second-password-2"))).toHaveProperty("error");
    expect(await sessionsOf(other.id)).toBeGreaterThan(1);
    expect(await changePasswordAction({}, form("first-password-1", "second-password-2"))).toEqual({ done: true });
    expect(await sessionsOf(other.id)).toBe(1);
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, other.id));
    expect(await verifyPassword(u.passwordHash, "second-password-2")).toBe(true);
  });
});
