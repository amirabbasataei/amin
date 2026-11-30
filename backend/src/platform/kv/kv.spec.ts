import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import IORedis from "ioredis";
import { FakeClock } from "../clock/clock";
import { MemoryKv, type KvStore } from "./kv";
import { RedisKv } from "./redis-kv";

function fromDotEnv(name: string): string | undefined {
  try {
    const line = readFileSync(join(__dirname, "..", "..", "..", ".env"), "utf8")
      .split(/\r?\n/)
      .find((l) => l.startsWith(`${name}=`));
    return line?.slice(name.length + 1).trim();
  } catch {
    return undefined;
  }
}
const redisUrl = process.env.REDIS_URL_TEST ?? fromDotEnv("REDIS_URL_TEST");

interface Harness {
  kv: KvStore;
  /** Lets `ms` of time pass (fake clock, or a real sleep for Redis). */
  wait(ms: number): Promise<void>;
}

/** The behaviour both stores must share: the Redis run (CI, Ubuntu) proves `RedisKv` matches `MemoryKv`. */
function contract(make: () => Promise<Harness>, prefix: () => string) {
  let h: Harness;
  let k: (name: string) => string;
  beforeEach(async () => {
    h = await make();
    const p = prefix();
    k = (name) => `${p}:${name}`;
  });

  it("stores a value until its TTL ends", async () => {
    await h.kv.set(k("a"), "1", 200);
    expect(await h.kv.get(k("a"))).toBe("1");
    expect(await h.kv.ttlMs(k("a"))).toBeGreaterThan(0);
    await h.wait(250);
    expect(await h.kv.get(k("a"))).toBeNull();
    expect(await h.kv.ttlMs(k("a"))).toBeNull();
  });

  it("sets only when absent with setNx", async () => {
    expect(await h.kv.setNx(k("n"), "first", 5000)).toBe(true);
    expect(await h.kv.setNx(k("n"), "second", 5000)).toBe(false);
    expect(await h.kv.get(k("n"))).toBe("first");
  });

  it("counts in a window that starts at the first increment", async () => {
    expect(await h.kv.incr(k("c"), 300)).toBe(1);
    expect(await h.kv.incr(k("c"), 300)).toBe(2);
    expect(await h.kv.incr(k("c"), 300)).toBe(3);
    await h.wait(350);
    expect(await h.kv.incr(k("c"), 300)).toBe(1);
  });

  it("counts every increment of a parallel burst exactly once", async () => {
    const counts = await Promise.all(Array.from({ length: 20 }, () => h.kv.incr(k("p"), 5000)));
    expect([...counts].sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it("deletes and tells how many keys existed, so one caller can consume a key", async () => {
    await h.kv.set(k("d1"), "x", 5000);
    expect(await h.kv.del(k("d1"), k("missing"))).toBe(1);
    expect(await h.kv.del(k("d1"))).toBe(0);
    await h.kv.set(k("d2"), "x", 5000);
    const results = await Promise.all([h.kv.del(k("d2")), h.kv.del(k("d2"))]);
    expect(results.sort()).toEqual([0, 1]);
  });

  it("renews a TTL without rewriting the value, and not for a missing key", async () => {
    await h.kv.set(k("e"), "keep", 200);
    expect(await h.kv.expire(k("e"), 5000)).toBe(true);
    await h.wait(250);
    expect(await h.kv.get(k("e"))).toBe("keep");
    expect(await h.kv.expire(k("gone"), 5000)).toBe(false);
    expect(await h.kv.get(k("gone"))).toBeNull();
  });

  it("keeps a set of members that ends with its TTL", async () => {
    await h.kv.sadd(k("s"), "a", 300);
    await h.kv.sadd(k("s"), "b", 300);
    await h.kv.sadd(k("s"), "a", 300);
    expect((await h.kv.smembers(k("s"))).sort()).toEqual(["a", "b"]);
    await h.kv.srem(k("s"), "a");
    expect(await h.kv.smembers(k("s"))).toEqual(["b"]);
    await h.wait(350);
    expect(await h.kv.smembers(k("s"))).toEqual([]);
  });
}

describe("MemoryKv", () => {
  contract(
    () => {
      const clock = new FakeClock();
      return Promise.resolve({
        kv: new MemoryKv(clock),
        wait: (ms) => {
          clock.advance(ms);
          return Promise.resolve();
        },
      });
    },
    () => "mem",
  );
});

const redisDescribe = redisUrl ? describe : describe.skip;

// Needs a live Redis (CI and the Ubuntu machine; the Windows server has none). Keys live under a
// unique prefix and expire on their own.
redisDescribe("RedisKv (redis)", () => {
  let redis: IORedis;
  const run = `kvtest-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  let n = 0;
  beforeAll(() => {
    redis = new IORedis(redisUrl as string);
  });
  afterAll(async () => {
    const keys = await redis.keys(`${run}:*`);
    if (keys.length > 0) await redis.del(...keys);
    redis.disconnect();
  });

  contract(
    () => Promise.resolve({ kv: new RedisKv(redis), wait: (ms) => sleep(ms) }),
    () => `${run}:${n++}`,
  );
});
