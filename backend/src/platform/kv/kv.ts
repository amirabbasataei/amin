import { Clock } from "../clock/clock";

export const KV_STORE = Symbol("KV_STORE");

/**
 * Short-lived shared state (OTP codes, attempt counters, sessions, per-route rate limits). Production
 * backs it with Redis so every API process sees the same keys; tests and the Windows dev server use
 * `MemoryKv`. Every key has a TTL: nothing here is durable, and nothing here is money.
 */
export interface KvStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlMs: number): Promise<void>;
  /** Sets the key only if it does not exist. Returns whether it was set. */
  setNx(key: string, value: string, ttlMs: number): Promise<boolean>;
  /** Deletes the keys and returns how many existed (so exactly one caller can "consume" a key). */
  del(...keys: string[]): Promise<number>;
  /** Atomically adds 1 (the first increment starts a window of `ttlMs`) and returns the new count. */
  incr(key: string, ttlMs: number): Promise<number>;
  /** Resets the TTL of an existing key without rewriting it. Returns false when the key is gone. */
  expire(key: string, ttlMs: number): Promise<boolean>;
  /** Remaining life in ms, or null when the key does not exist. */
  ttlMs(key: string): Promise<number | null>;
  sadd(key: string, member: string, ttlMs: number): Promise<void>;
  srem(key: string, member: string): Promise<void>;
  smembers(key: string): Promise<string[]>;
}

interface Entry {
  value: string | Set<string>;
  expiresAt: number;
}

/** In-process `KvStore` driven by the injected `Clock`, so tests can move time with `FakeClock`. */
export class MemoryKv implements KvStore {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly clock: Clock) {}

  private live(key: string): Entry | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.clock.now().getTime()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry;
  }

  private expiry(ttlMs: number): number {
    return this.clock.now().getTime() + ttlMs;
  }

  get(key: string): Promise<string | null> {
    const entry = this.live(key);
    return Promise.resolve(typeof entry?.value === "string" ? entry.value : null);
  }

  set(key: string, value: string, ttlMs: number): Promise<void> {
    this.entries.set(key, { value, expiresAt: this.expiry(ttlMs) });
    return Promise.resolve();
  }

  setNx(key: string, value: string, ttlMs: number): Promise<boolean> {
    if (this.live(key)) return Promise.resolve(false);
    this.entries.set(key, { value, expiresAt: this.expiry(ttlMs) });
    return Promise.resolve(true);
  }

  del(...keys: string[]): Promise<number> {
    let removed = 0;
    for (const key of keys) {
      if (this.live(key)) removed++;
      this.entries.delete(key);
    }
    return Promise.resolve(removed);
  }

  incr(key: string, ttlMs: number): Promise<number> {
    const entry = this.live(key);
    if (!entry || typeof entry.value !== "string") {
      this.entries.set(key, { value: "1", expiresAt: this.expiry(ttlMs) });
      return Promise.resolve(1);
    }
    const next = Number(entry.value) + 1;
    entry.value = String(next);
    return Promise.resolve(next);
  }

  expire(key: string, ttlMs: number): Promise<boolean> {
    const entry = this.live(key);
    if (entry) entry.expiresAt = this.expiry(ttlMs);
    return Promise.resolve(entry !== undefined);
  }

  ttlMs(key: string): Promise<number | null> {
    const entry = this.live(key);
    return Promise.resolve(entry ? entry.expiresAt - this.clock.now().getTime() : null);
  }

  sadd(key: string, member: string, ttlMs: number): Promise<void> {
    const entry = this.live(key);
    const members = entry?.value instanceof Set ? entry.value : new Set<string>();
    members.add(member);
    this.entries.set(key, { value: members, expiresAt: this.expiry(ttlMs) });
    return Promise.resolve();
  }

  srem(key: string, member: string): Promise<void> {
    const entry = this.live(key);
    if (entry?.value instanceof Set) entry.value.delete(member);
    return Promise.resolve();
  }

  smembers(key: string): Promise<string[]> {
    const entry = this.live(key);
    return Promise.resolve(entry?.value instanceof Set ? [...entry.value] : []);
  }
}
