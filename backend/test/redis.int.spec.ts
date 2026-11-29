import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import IORedis from "ioredis";
import { createTestApp, testEnv } from "./app.e2e";
import { BullJobQueue } from "../src/platform/queue/bull-queue";
import type { PlatformConfig } from "../src/platform/platform.config";
import { platformConfig } from "../src/platform/platform.config";

// These need a live Redis (the Windows dev server has none; CI and the Ubuntu machine do).
// They only touch keys they create (a unique queue name, and the `rl:public:` rate-limit prefix).
function fromDotEnv(name: string): string | undefined {
  try {
    const line = readFileSync(join(__dirname, "..", ".env"), "utf8")
      .split(/\r?\n/)
      .find((l) => l.startsWith(`${name}=`));
    return line?.slice(name.length + 1).trim();
  } catch {
    return undefined;
  }
}
const url = process.env.REDIS_URL_TEST ?? fromDotEnv("REDIS_URL_TEST");
const d = url ? describe : describe.skip;

d("BullMQ job queue (redis)", () => {
  let queue: BullJobQueue;
  const name = `p4-${Date.now()}`;

  beforeAll(() => {
    const config: PlatformConfig = platformConfig("public", testEnv({ REDIS_URL: url as string }));
    queue = new BullJobQueue(config);
  });
  afterAll(() => queue.onApplicationShutdown());

  it("runs a job once, even when added twice with the same jobId", async () => {
    const seen: unknown[] = [];
    queue.work(name, (job) => {
      seen.push(job.data);
      return Promise.resolve();
    });
    await queue.add(name, "publish", { n: 1 }, { jobId: "evt-1" });
    await queue.add(name, "publish", { n: 1 }, { jobId: "evt-1" });
    for (let i = 0; i < 50 && seen.length === 0; i++) await sleep(100);
    await sleep(300);
    expect(seen).toEqual([{ n: 1 }]);
  });

  it("accepts the job ids the outbox relay uses (outbox-<n>) and dedupes them", async () => {
    const outboxName = `${name}-outbox`;
    const seen: string[] = [];
    queue.work(outboxName, (job) => {
      seen.push(`${job.name}:${job.id}`);
      return Promise.resolve();
    });
    // The relay re-adds a row after a crash between queueing and commit; BullMQ must ignore the repeat.
    await queue.add(outboxName, "sms.send", { n: 12 }, { jobId: "outbox-12" });
    await queue.add(outboxName, "sms.send", { n: 12 }, { jobId: "outbox-12" });
    for (let i = 0; i < 50 && seen.length === 0; i++) await sleep(100);
    await sleep(300);
    expect(seen).toEqual(["sms.send:outbox-12"]);
  });

  it("retries a failing job with backoff", async () => {
    const retryName = `${name}-retry`;
    let attempts = 0;
    queue.work(retryName, () => {
      attempts++;
      return attempts < 2 ? Promise.reject(new Error("planned")) : Promise.resolve();
    });
    await queue.add(retryName, "flaky", {}, { attempts: 3 });
    for (let i = 0; i < 80 && attempts < 2; i++) await sleep(100);
    expect(attempts).toBe(2);
  });
});

d("rate limit store (redis)", () => {
  // Created in beforeAll: describe bodies also run when the block is skipped.
  let redis: IORedis;
  const clear = async () => {
    const keys = await redis.keys("rl:public:*");
    if (keys.length > 0) await redis.del(...keys);
  };
  beforeAll(async () => {
    redis = new IORedis(url as string);
    await clear();
  });
  afterAll(async () => {
    await clear();
    redis.disconnect();
  });

  it("shares the counter between two app instances", async () => {
    const a = await createTestApp("public", { redisUrl: url });
    const b = await createTestApp("public", { redisUrl: url });
    try {
      for (let i = 0; i < 200; i++) await a.inject({ method: "GET", url: "/csrf" });
      let last = 0;
      for (let i = 0; i < 101; i++) {
        last = (await b.inject({ method: "GET", url: "/csrf" })).statusCode;
      }
      expect(last).toBe(429);
    } finally {
      await a.close();
      await b.close();
    }
  });
});
