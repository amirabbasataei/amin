import type { Redis } from "ioredis";
import type { KvStore } from "./kv";

// INCR and the first-time PEXPIRE in one step: a crash between two commands must never leave a
// counter without a TTL (it would block that caller forever).
const INCR_WITH_TTL = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return count
`;

// SADD refreshes the set's TTL so an active user's session index outlives their newest session.
const SADD_WITH_TTL = `
redis.call('SADD', KEYS[1], ARGV[1])
redis.call('PEXPIRE', KEYS[1], ARGV[2])
return 1
`;

/** `KvStore` over Redis. Commands fail when Redis is unreachable, so callers fail closed. */
export class RedisKv implements KvStore {
  constructor(private readonly redis: Redis) {}

  get(key: string): Promise<string | null> {
    return this.redis.get(key);
  }

  async set(key: string, value: string, ttlMs: number): Promise<void> {
    await this.redis.set(key, value, "PX", ttlMs);
  }

  async setNx(key: string, value: string, ttlMs: number): Promise<boolean> {
    return (await this.redis.set(key, value, "PX", ttlMs, "NX")) === "OK";
  }

  async del(...keys: string[]): Promise<number> {
    return keys.length === 0 ? 0 : this.redis.del(...keys);
  }

  async incr(key: string, ttlMs: number): Promise<number> {
    return Number(await this.redis.eval(INCR_WITH_TTL, 1, key, String(ttlMs)));
  }

  async expire(key: string, ttlMs: number): Promise<boolean> {
    return (await this.redis.pexpire(key, ttlMs)) === 1;
  }

  async ttlMs(key: string): Promise<number | null> {
    const ms = await this.redis.pttl(key);
    return ms < 0 ? null : ms;
  }

  async sadd(key: string, member: string, ttlMs: number): Promise<void> {
    await this.redis.eval(SADD_WITH_TTL, 1, key, member, String(ttlMs));
  }

  async srem(key: string, member: string): Promise<void> {
    await this.redis.srem(key, member);
  }

  smembers(key: string): Promise<string[]> {
    return this.redis.smembers(key);
  }
}
