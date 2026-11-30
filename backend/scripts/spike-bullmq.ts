// Phase 0 spike (DEVELOPMENT_PLAN.md D5): proves BullMQ works against the Redis-compatible store
// (Memurai on Windows). Run: npm run spike:bullmq -w amin-backend
// Checks: server version, enqueue -> worker round trip, retry with backoff, delayed job, clean exit.
import { Queue, QueueEvents, Worker } from "bullmq";
import IORedis from "ioredis";

const url = process.env.REDIS_URL ?? "redis://localhost:6379";
const name = `spike-${Date.now()}`;

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`);
  process.exit(1);
}

async function main() {
  // BullMQ requires maxRetriesPerRequest: null on worker connections.
  const connection = new IORedis(url, { maxRetriesPerRequest: null });
  const info = await connection.info("server");
  const field = (k: string) => info.match(new RegExp(`${k}:(.+)`))?.[1]?.trim() ?? "?";
  console.log(
    `server: redis_version=${field("redis_version")} ${info.includes("memurai") ? "(Memurai)" : ""}`,
  );

  const queue = new Queue(name, { connection });
  // BullMQ does not close connections it is handed, so keep the duplicates and disconnect them at the end.
  const eventsConnection = connection.duplicate();
  const workerConnection = connection.duplicate();
  const events = new QueueEvents(name, { connection: eventsConnection });
  await events.waitUntilReady();

  let attempts = 0;
  const worker = new Worker(
    name,
    async (job) => {
      if (job.name === "flaky") {
        attempts++;
        if (attempts < 2) throw new Error("planned failure");
      }
      return { echoed: job.data };
    },
    { connection: workerConnection },
  );
  await worker.waitUntilReady();

  const t = (p: Promise<unknown>, label: string) =>
    Promise.race([
      p,
      new Promise((_, rej) => setTimeout(() => rej(new Error(`timeout: ${label}`)), 15_000)),
    ]);

  const j1 = await queue.add("echo", { hello: "world" });
  const r1 = (await t(j1.waitUntilFinished(events), "echo")) as { echoed: { hello: string } };
  if (r1.echoed.hello !== "world") fail("echo result mismatch");
  console.log("ok: enqueue -> worker round trip");

  const j2 = await queue.add(
    "flaky",
    { n: 1 },
    { attempts: 3, backoff: { type: "exponential", delay: 100 } },
  );
  await t(j2.waitUntilFinished(events), "flaky");
  if (attempts !== 2) fail(`expected 2 attempts, saw ${attempts}`);
  console.log("ok: retry with exponential backoff (2 attempts)");

  const started = Date.now();
  const j3 = await queue.add("echo", { delayed: true }, { delay: 1000 });
  await t(j3.waitUntilFinished(events), "delayed");
  if (Date.now() - started < 900) fail("delayed job ran too early");
  console.log("ok: delayed job (>=1s)");

  await worker.close();
  await events.close();
  await queue.obliterate({ force: true });
  await queue.close();
  connection.disconnect();
  eventsConnection.disconnect();
  workerConnection.disconnect();
  console.log("PASS: BullMQ spike");
}

main().catch((err) => fail(String(err)));
