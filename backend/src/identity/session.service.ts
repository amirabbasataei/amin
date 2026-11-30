import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { Clock } from "../platform/clock/clock";
import { KV_STORE, type KvStore } from "../platform/kv/kv";
import { SESSION } from "./identity.config";

/** 32 random bytes, base64url: what the browser holds. */
export const SESSION_ID = /^[A-Za-z0-9_-]{43}$/;

export interface SessionRecord {
  /** Public handle for `GET /me/sessions` and `DELETE /me/sessions/{id}`; not the cookie value. */
  id: string;
  userId: string;
  ownerId: string;
  createdAt: number;
  userAgent: string | null;
  /** Coarse client address (`5.113.x.x`), enough for the user to recognise a device. */
  ipHint: string | null;
}

export interface SessionMeta {
  ip?: string | null;
  userAgent?: string | null;
}

export interface Resolved {
  record: SessionRecord;
  /** Index key of the session (the cookie value is never stored). */
  handle: string;
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** `5.113.20.7` -> `5.113.x.x`; IPv6 keeps its first two groups. */
export function ipHint(ip: string | null | undefined): string | null {
  if (!ip) return null;
  const v4 = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(ip);
  if (v4) return `${v4[1]}.${v4[2]}.x.x`;
  const groups = ip.split(":");
  return groups.length > 2 ? `${groups[0]}:${groups[1]}::x` : null;
}

/**
 * Customer sessions in the shared key-value store (Redis in production). The browser holds an opaque
 * random id; the store is keyed by its SHA-256, so reading Redis does not yield usable cookies. A
 * per-user index lets a user list and end their own sessions.
 *
 * A session ends when it is idle for `SESSION.idleMs`, is older than `SESSION.absoluteMs`, or is
 * revoked. Every use renews the idle timer with a TTL-only update, so a revoke racing with a request can
 * never bring a session back.
 */
@Injectable()
export class SessionService {
  constructor(
    @Inject(KV_STORE) private readonly kv: KvStore,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  private key(handle: string): string {
    return `sess:${handle}`;
  }

  private indexKey(userId: string): string {
    return `usess:${userId}`;
  }

  private remainingMs(record: SessionRecord): number {
    return record.createdAt + SESSION.absoluteMs - this.clock.now().getTime();
  }

  /** Starts a session and returns the cookie value. Ends the user's oldest sessions beyond the cap. */
  async create(
    who: { userId: string; ownerId: string },
    meta: SessionMeta = {},
  ): Promise<{ sid: string; record: SessionRecord }> {
    const sid = randomBytes(32).toString("base64url");
    const handle = sha256(sid);
    const record: SessionRecord = {
      id: randomUUID(),
      userId: who.userId,
      ownerId: who.ownerId,
      createdAt: this.clock.now().getTime(),
      userAgent: meta.userAgent ? meta.userAgent.slice(0, 200) : null,
      ipHint: ipHint(meta.ip),
    };
    await this.kv.set(this.key(handle), JSON.stringify(record), SESSION.idleMs);
    await this.kv.sadd(this.indexKey(who.userId), handle, SESSION.absoluteMs);
    await this.enforceCap(who.userId, handle);
    return { sid, record };
  }

  /** The live session for a cookie value, or null (unknown, expired or revoked). Renews the idle timer. */
  async resolve(sid: string): Promise<Resolved | null> {
    if (!SESSION_ID.test(sid)) return null;
    const handle = sha256(sid);
    const record = await this.load(handle);
    if (!record) return null;
    const remaining = this.remainingMs(record);
    if (remaining <= 0) {
      await this.drop(record.userId, handle);
      return null;
    }
    // TTL-only: never rewrites the record, so a concurrent revoke cannot be undone by this request.
    const alive = await this.kv.expire(this.key(handle), Math.min(SESSION.idleMs, remaining));
    return alive ? { record, handle } : null;
  }

  /** Ends the session for a cookie value. Returns the record when there was one. */
  async revokeBySid(sid: string): Promise<SessionRecord | null> {
    if (!SESSION_ID.test(sid)) return null;
    const handle = sha256(sid);
    const record = await this.load(handle);
    if (!record) return null;
    await this.drop(record.userId, handle);
    return record;
  }

  /** The user's live sessions, newest first. Cleans index entries whose session has expired. */
  async list(userId: string): Promise<Array<{ handle: string; record: SessionRecord }>> {
    const out: Array<{ handle: string; record: SessionRecord }> = [];
    for (const handle of await this.kv.smembers(this.indexKey(userId))) {
      const record = await this.load(handle);
      if (record && record.userId === userId && this.remainingMs(record) > 0) {
        out.push({ handle, record });
      } else {
        await this.kv.srem(this.indexKey(userId), handle);
      }
    }
    return out.sort((a, b) => b.record.createdAt - a.record.createdAt);
  }

  /** Ends one of the user's sessions by its public id. False when it is not theirs or does not exist. */
  async revokeById(userId: string, publicId: string): Promise<boolean> {
    const found = (await this.list(userId)).find((s) => s.record.id === publicId);
    if (!found) return false;
    await this.drop(userId, found.handle);
    return true;
  }

  /** Ends every session of a user (suspension, "sign out everywhere"). Returns how many ended. */
  async revokeAll(userId: string): Promise<number> {
    const sessions = await this.list(userId);
    for (const s of sessions) await this.drop(userId, s.handle);
    return sessions.length;
  }

  private async load(handle: string): Promise<SessionRecord | null> {
    const raw = await this.kv.get(this.key(handle));
    return raw ? (JSON.parse(raw) as SessionRecord) : null;
  }

  private async drop(userId: string, handle: string): Promise<void> {
    await this.kv.del(this.key(handle));
    await this.kv.srem(this.indexKey(userId), handle);
  }

  private async enforceCap(userId: string, keep: string): Promise<void> {
    const sessions = await this.list(userId);
    const excess = sessions.length - SESSION.maxPerUser;
    if (excess <= 0) return;
    const oldest = sessions
      .filter((s) => s.handle !== keep)
      .sort((a, b) => a.record.createdAt - b.record.createdAt)
      .slice(0, excess);
    for (const s of oldest) await this.drop(userId, s.handle);
  }
}
