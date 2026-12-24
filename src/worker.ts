import "dotenv/config";
import { BATCH_QUEUE, boss, GENERATE_QUEUE, type GenerateJob } from "./lib/jobs/queue";
import { runBatch } from "./lib/jobs/run-batch";
import { closeBrowser } from "./lib/export/pdf";
import { runGeneration } from "./lib/jobs/run-generation";
import { housekeeping } from "./lib/jobs/housekeeping";
import { features } from "./lib/env";
import { sql } from "./lib/db";

async function main() {
  const b = await boss({ worker: true });
  const concurrency = Number(process.env.WORKER_CONCURRENCY ?? 4);
  await b.work<GenerateJob>(GENERATE_QUEUE, { localConcurrency: concurrency, pollingIntervalSeconds: 1 }, async (jobs) => {
    for (const job of jobs) await runGeneration(job.data.projectId, job.data.usageId);
  });
  await b.work<{ batchId: string }>(BATCH_QUEUE, { localConcurrency: 2, pollingIntervalSeconds: 1 }, async (jobs) => {
    for (const job of jobs) await runBatch(job.data.batchId);
  });
  console.log(`[worker] listening (generation concurrency ${concurrency}, AI ${features.aiLive ? "live: Claude" : "demo mode"})`);
  const sweep = () => housekeeping().catch((e) => console.error("[worker] housekeeping failed:", (e as Error).message));
  await sweep();
  const timer = setInterval(sweep, 30_000);
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    console.log("[worker] shutting down…");
    clearInterval(timer);
    // Finish the jobs in hand; anything cut off is picked up again when its lease runs out.
    await b.stop({ graceful: true, timeout: 30_000 });
    await closeBrowser();
    await sql.end({ timeout: 5 });
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
