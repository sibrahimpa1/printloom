import { PgBoss } from "pg-boss";
import { env } from "../env";

export const GENERATE_QUEUE = "generate-product";
export const BATCH_QUEUE = "personalise-batch";
export interface GenerateJob {
  projectId: string;
  usageId: string;
}

/**
 * Background jobs run on pg-boss: a durable queue stored in the same Postgres,
 * so there is no extra infrastructure (Redis) to operate. The web app only
 * enqueues; `npm run worker` (or the `worker` service in Docker) processes.
 * Scale out by running more worker containers.
 */
const g = globalThis as unknown as { __plBoss?: Promise<PgBoss> };

export function boss(opts: { worker?: boolean } = {}): Promise<PgBoss> {
  g.__plBoss ??= (async () => {
    const b = new PgBoss({
      connectionString: env.databaseUrl,
      max: 4,
      // Only the worker runs maintenance/scheduling; the web app just sends jobs.
      supervise: !!opts.worker,
      schedule: false,
    });
    b.on("error", (e: unknown) => console.error("[pg-boss]", e));
    await b.start();
    await b.createQueue(GENERATE_QUEUE).catch(() => {});
    await b.createQueue(BATCH_QUEUE).catch(() => {});
    return b;
  })();
  return g.__plBoss;
}

export async function enqueueGeneration(job: GenerateJob, priority = 0): Promise<string | null> {
  const b = await boss();
  return b.send(GENERATE_QUEUE, job, { priority, retryLimit: 0, expireInSeconds: 15 * 60 });
}

export async function enqueueBatch(batchId: string): Promise<string | null> {
  return (await boss()).send(BATCH_QUEUE, { batchId }, { retryLimit: 0, expireInSeconds: 60 * 60 });
}
