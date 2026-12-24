import { mkdir, readFile, rm, rename, writeFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { and, asc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { db, schema } from "../db";
import { env } from "../env";
import { inlineImages } from "../storage";
import { personalise } from "../doc/personalise";
import { runTitle } from "../doc/text";
import { docSpecSchema, type DocSpec } from "../doc/types";
import { layoutOf, planSheets, withoutBleed } from "../doc/impose";
import { imposePdf } from "../export/impose";
import { withLayout } from "../export/measure";
import { pagePdf } from "../export/pdf";
import { logActivity } from "../activity";
import { enqueueBatch } from "./queue";

const LEASE_MINUTES = 3;
const MAX_ATTEMPTS = 3;
/** Copies printed before the browser page is reopened; also the longest one batch holds a render slot. */
const CHUNK = 10;
export const KEEP_DAYS = 7;

const b = schema.batches, items = schema.batchItems;
const folder = (id: string) => {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Invalid batch id");
  return resolve(env.storageDir, "batches", id);
};
export const fileType = (output: "zip" | "pdf" | "sheets") => (output === "zip" ? "zip" : "pdf");
export const batchFile = (batch: { id: string; output: "zip" | "pdf" | "sheets" }) => join(folder(batch.id), `result.${fileType(batch.output)}`);
const copyPath = (id: string, position: number) => join(folder(id), `${position}.pdf`);
const exists = (p: string) => stat(p).then((s) => s.size > 0, () => false);

/** Written under another name first, so a crash can never leave half a file that looks finished. */
async function writeWhole(path: string, data: Uint8Array) {
  await writeFile(`${path}.part`, data);
  await rename(`${path}.part`, path);
}

/**
 * Print every copy of a batch. Safe to deliver twice and to resume: one worker owns
 * the lease, finished copies are kept on disk, and a cancelled batch stops at the next copy.
 */
export async function runBatch(id: string): Promise<void> {
  const lease = sql`now() + make_interval(mins => ${LEASE_MINUTES})`;
  const [batch] = await db.update(b).set({ status: "running", leaseUntil: lease, attempts: sql`${b.attempts} + 1` })
    .where(and(eq(b.id, id), or(eq(b.status, "queued"), and(eq(b.status, "running"), lt(b.leaseUntil, sql`now()`))))).returning();
  if (!batch) return;
  const mine = and(eq(b.id, id), eq(b.status, "running"), eq(b.attempts, batch.attempts));
  const keep = async () => (await db.update(b).set({ leaseUntil: lease }).where(mine).returning({ id: b.id })).length > 0;

  try {
    const stored = docSpecSchema.parse(batch.spec), spec = batch.output === "sheets" ? withoutBleed(stored) : stored;
    await mkdir(folder(id), { recursive: true });
    const images = await inlineImages(spec, batch.userId);
    const rows = await db.select().from(items).where(eq(items.batchId, id)).orderBy(asc(items.position));
    const todo: Row[] = [];
    for (const r of rows) if (r.status === "waiting" || !(await exists(copyPath(id, r.position)))) todo.push(r);

    for (let i = 0; i < todo.length; i += CHUNK) {
      const owned = await withLayout(spec, images, async (measure, page) => {
        for (const r of todo.slice(i, i + CHUNK)) {
          if (!(await keep())) return false;
          const copy = await personalise(spec, r.values, measure);
          await measure(copy.spec); // leaves this copy on the page
          await writeWhole(copyPath(id, r.position), await pagePdf(page, copy.spec));
          await db.update(items).set({ status: copy.status, note: copy.note }).where(and(eq(items.batchId, id), eq(items.position, r.position)));
        }
        return true;
      });
      if (!owned) return;
    }
    if (!(await keep())) return;
    await writeWhole(batchFile(batch), batch.output === "zip" ? await zip(id, rows) : batch.output === "pdf" ? await merge(id, rows, spec) : await sheets(id, rows, spec));
    const done = await db.update(b).set({ status: "done", leaseUntil: null, finishedAt: new Date() }).where(mine).returning({ id: b.id });
    if (!done.length) return;
    await logActivity(batch.userId, "batch.finished", { batchId: id, projectId: batch.projectId, copies: rows.length });
    for (const r of rows) await rm(copyPath(id, r.position), { force: true });
  } catch (e) {
    console.error(`[batch] ${id} failed:`, (e as Error).message);
    await db.update(b).set({ status: "failed", error: "Something went wrong while printing the copies.", leaseUntil: null, finishedAt: new Date() }).where(mine);
  }
}

type Row = typeof items.$inferSelect;

async function zip(id: string, rows: Row[]): Promise<Uint8Array> {
  const z = new JSZip();
  for (const r of rows) z.file(`${r.fileName}.pdf`, await readFile(copyPath(id, r.position)));
  return z.generateAsync({ type: "uint8array", compression: "STORE" }); // PDFs are already compressed
}

async function merge(id: string, rows: Row[], spec: DocSpec): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  out.setTitle(runTitle(spec));
  for (const r of rows) {
    const copy = await PDFDocument.load(await readFile(copyPath(id, r.position)));
    for (const p of await out.copyPages(copy, copy.getPageIndices())) out.addPage(p);
  }
  return out.save();
}

/** Every copy on shared paper. After one cut the piles are in list order. */
function sheets(id: string, rows: Row[], spec: DocSpec): Promise<Uint8Array> {
  const plan = planSheets(spec.pages.length, rows.length, layoutOf(spec), spec.theme.pageSize);
  return imposePdf(plan, runTitle(spec), (copy) => readFile(copyPath(id, rows[copy].position)));
}

/** Pick up batches whose worker died, and give up after a few tries. */
export async function recoverBatches(enqueue: typeof enqueueBatch = enqueueBatch) {
  const stuck = await db.select({ id: b.id, attempts: b.attempts }).from(b).where(or(and(eq(b.status, "running"), lt(b.leaseUntil, sql`now()`)), and(eq(b.status, "queued"), sql`${b.createdAt} < now() - interval '10 minutes'`, sql`${b.leaseUntil} is null or ${b.leaseUntil} < now()`))).limit(20);
  for (const s of stuck) {
    if (s.attempts >= MAX_ATTEMPTS) await db.update(b).set({ status: "failed", error: "The run was interrupted too many times.", finishedAt: new Date(), leaseUntil: null }).where(and(eq(b.id, s.id), inArray(b.status, ["running", "queued"])));
    else {
      // The lease on a queued row keeps the next sweep from sending it again right away.
      await db.update(b).set({ status: "queued", leaseUntil: lease10() }).where(and(eq(b.id, s.id), eq(b.attempts, s.attempts), inArray(b.status, ["running", "queued"])));
      await enqueue(s.id);
    }
  }
}
const lease10 = () => sql`now() + interval '10 minutes'`;

/** Customer names shouldn't stay on disk forever. */
export async function dropOldBatches() {
  const old = await db.select({ id: b.id }).from(b).where(or(lt(b.createdAt, sql`now() - make_interval(days => ${KEEP_DAYS})`), and(eq(b.status, "canceled"), lt(b.createdAt, sql`now() - interval '1 hour'`)))).limit(50);
  for (const { id } of old) {
    await rm(folder(id), { recursive: true, force: true });
    await db.delete(b).where(eq(b.id, id));
  }
}
