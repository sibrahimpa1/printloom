import "dotenv/config";
import { boss, GENERATE_QUEUE, type GenerateJob } from "./lib/jobs/queue";
import { runGeneration } from "./lib/jobs/run-generation";
import { features } from "./lib/env";

async function main() {
  const b = await boss({ worker: true });
  const concurrency = Number(process.env.WORKER_CONCURRENCY ?? 4);
  await b.work<GenerateJob>(GENERATE_QUEUE, { localConcurrency: concurrency, pollingIntervalSeconds: 1 }, async (jobs) => {
    for (const job of jobs) await runGeneration(job.data.projectId, job.data.usageId);
  });
  console.log(`[worker] listening on "${GENERATE_QUEUE}" (concurrency ${concurrency}, AI ${features.aiLive ? "live: Claude" : "demo mode"})`);
  const stop = async () => {
    console.log("[worker] shutting down…");
    await b.stop({ graceful: true, timeout: 30_000 });
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
