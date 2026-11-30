import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { ipHint, SESSION_ID, type SessionMeta } from "../identity/session.service";
import { Clock } from "../platform/clock/clock";
import { Db } from "../platform/db/db";
import { KV_STORE, type KvStore } from "../platform/kv/kv";
import { STAFF_SESSION } from "./staff.config";

export interface StaffSessionRecord {
  /** Public id (`staff_sessions.id`); not the cookie value. Stays the same when TOTP verification replaces the cookie. */
  id: string;
  staffId: string;
  /** Start of the sign-in; the 8 hour absolute limit counts from here, through every rotation. */
  createdAt: number;
  /** False after the password, true once the second factor (or enrolment) succeeded. */
  verified: boolean;
  verifiedAt: number | null;
  userAgent: string | null;
  ipHint: string | null;
}

export interface ResolvedStaffSession {
  record: StaffSessionRecord;
  /** Index key of the session (the cookie value is never stored). */
  handle: string;
}

export type EndReason = "logout" | "revoked" | "rotated" | "password_changed" | "disabled";

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/**
 * Staff sessions in the shared key-value store (Redis in production), keyed by the SHA-256 of the opaque
 * cookie value. Two stages:
 *   partial   after the password: lives `partialMs` (fixed, not renewed), proves nothing but the password and can
 *             only finish the second factor or enrolment;
 *   verified  after TOTP/recovery code: idle `idleMs`, absolute `absoluteMs`. Use renews the idle timer with a
 *             TTL-only update, so a revoke racing with a request can never bring a session back.
 * Stage changes issue a NEW cookie value (rotation), so a value seen before the second factor is worthless
 * afterwards. Records are immutable; the mutable bits live in their own keys (`:reauth`, `:enroll`).
 * `staff_sessions` keeps the durable audit of sign-ins.
 */
@Injectable()
export class StaffSessionService {
  constructor(
    @Inject(KV_STORE) private readonly kv: KvStore,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(Db) private readonly db: Db,
  ) {}

  private key(handle: string): string {
    return `ssess:${handle}`;
  }

  private indexKey(staffId: string): string {
    return `sidx:${staffId}`;
  }

  private remainingMs(record: StaffSessionRecord): number {
    return record.createdAt + STAFF_SESSION.absoluteMs - this.clock.now().getTime();
  }

  private async store(record: StaffSessionRecord): Promise<string> {
    const sid = randomBytes(32).toString("base64url");
    const handle = sha256(sid);
    const ttl = record.verified
      ? Math.min(STAFF_SESSION.idleMs, this.remainingMs(record))
      : STAFF_SESSION.partialMs;
    await this.kv.set(this.key(handle), JSON.stringify(record), ttl);
    await this.kv.sadd(this.indexKey(record.staffId), handle, STAFF_SESSION.absoluteMs);
    return sid;
  }

  /** After a correct password: a partial session. Ends the member's oldest sessions beyond the cap. */
  async createPartial(
    staffId: string,
    meta: SessionMeta = {},
  ): Promise<{ sid: string; record: StaffSessionRecord }> {
    const now = this.clock.now();
    const record: StaffSessionRecord = {
      id: randomUUID(),
      staffId,
      createdAt: now.getTime(),
      verified: false,
      verifiedAt: null,
      userAgent: meta.userAgent ? meta.userAgent.slice(0, 200) : null,
      ipHint: ipHint(meta.ip),
    };
    await this.db.query(
      `INSERT INTO staff_sessions (id, staff_id, created_at, ip, user_agent) VALUES ($1,$2,$3,$4,$5)`,
      [record.id, staffId, now, meta.ip ?? null, record.userAgent],
    );
    const sid = await this.store(record);
    await this.enforceCap(staffId, sha256(sid));
    return { sid, record };
  }

  /**
   * The second factor succeeded: replaces the partial session by a verified one with a new cookie value,
   * same public id, same start time. Returns null when the partial session is gone.
   */
  async promote(oldSid: string): Promise<{ sid: string; record: StaffSessionRecord } | null> {
    const found = await this.resolve(oldSid, { renew: false });
    if (!found || found.record.verified) return null;
    // Consume the old value first, so two racing promotions cannot both succeed.
    if ((await this.kv.del(this.key(found.handle))) !== 1) return null;
    await this.kv.srem(this.indexKey(found.record.staffId), found.handle);

    const now = this.clock.now();
    const record: StaffSessionRecord = {
      ...found.record,
      verified: true,
      verifiedAt: now.getTime(),
    };
    await this.db.query("UPDATE staff_sessions SET verified_at = $2 WHERE id = $1", [
      record.id,
      now,
    ]);
    const sid = await this.store(record);
    return { sid, record };
  }

  /**
   * The live session for a cookie value, or null (unknown, expired, revoked). A verified session's idle
   * timer is renewed unless `renew` is false.
   */
  async resolve(
    sid: string,
    options: { renew?: boolean } = {},
  ): Promise<ResolvedStaffSession | null> {
    if (!SESSION_ID.test(sid)) return null;
    const handle = sha256(sid);
    const raw = await this.kv.get(this.key(handle));
    if (!raw) return null;
    const record = JSON.parse(raw) as StaffSessionRecord;
    const remaining = this.remainingMs(record);
    if (remaining <= 0) {
      await this.drop(record, handle, "revoked");
      return null;
    }
    if (record.verified && options.renew !== false) {
      const alive = await this.kv.expire(
        this.key(handle),
        Math.min(STAFF_SESSION.idleMs, remaining),
      );
      if (!alive) return null;
    }
    return { record, handle };
  }

  /** Marks the session as freshly confirmed (re-auth) for `reauthWindowMs`. */
  async markReauthenticated(handle: string): Promise<void> {
    await this.kv.set(`${this.key(handle)}:reauth`, "1", STAFF_SESSION.reauthWindowMs);
  }

  /** Milliseconds left of the re-auth window, or 0. */
  async reauthRemainingMs(handle: string): Promise<number> {
    return (await this.kv.ttlMs(`${this.key(handle)}:reauth`)) ?? 0;
  }

  /** The secret of an enrolment in progress (sealed by the caller), kept only while the partial session lives. */
  async setPendingEnrollment(handle: string, sealed: string): Promise<void> {
    await this.kv.set(`${this.key(handle)}:enroll`, sealed, STAFF_SESSION.partialMs);
  }

  async getPendingEnrollment(handle: string): Promise<string | null> {
    return this.kv.get(`${this.key(handle)}:enroll`);
  }

  /** Ends the session for a cookie value. Returns its record when there was one. */
  async revokeBySid(sid: string, reason: EndReason = "logout"): Promise<StaffSessionRecord | null> {
    const found = await this.resolve(sid, { renew: false });
    if (!found) return null;
    await this.drop(found.record, found.handle, reason);
    return found.record;
  }

  /** The member's live sessions, newest first; cleans index entries whose session expired. */
  async list(staffId: string): Promise<Array<ResolvedStaffSession>> {
    const out: ResolvedStaffSession[] = [];
    for (const handle of await this.kv.smembers(this.indexKey(staffId))) {
      const raw = await this.kv.get(this.key(handle));
      const record = raw ? (JSON.parse(raw) as StaffSessionRecord) : null;
      if (record && record.staffId === staffId && this.remainingMs(record) > 0) {
        out.push({ record, handle });
      } else {
        await this.kv.srem(this.indexKey(staffId), handle);
      }
    }
    return out.sort((a, b) => b.record.createdAt - a.record.createdAt);
  }

  /**
   * Ends every session of a member, except the one whose handle is `keep`. Call it whenever access
   * changes (disabled, password or authenticator reset, role change): the guard reads the member afresh on
   * every request, but a reset must also end the sessions that proved the old credentials.
   */
  async revokeAll(staffId: string, reason: EndReason, keep?: string): Promise<number> {
    let ended = 0;
    for (const s of await this.list(staffId)) {
      if (s.handle === keep) continue;
      await this.drop(s.record, s.handle, reason);
      ended++;
    }
    return ended;
  }

  private async drop(record: StaffSessionRecord, handle: string, reason: EndReason): Promise<void> {
    await this.kv.del(this.key(handle), `${this.key(handle)}:reauth`, `${this.key(handle)}:enroll`);
    await this.kv.srem(this.indexKey(record.staffId), handle);
    await this.db.query(
      "UPDATE staff_sessions SET ended_at = $2, end_reason = $3 WHERE id = $1 AND ended_at IS NULL",
      [record.id, this.clock.now(), reason],
    );
  }

  private async enforceCap(staffId: string, keep: string): Promise<void> {
    const sessions = await this.list(staffId);
    const excess = sessions.length - STAFF_SESSION.maxPerStaff;
    if (excess <= 0) return;
    const oldest = sessions
      .filter((s) => s.handle !== keep)
      .sort((a, b) => a.record.createdAt - b.record.createdAt)
      .slice(0, excess);
    for (const s of oldest) await this.drop(s.record, s.handle, "revoked");
  }
}
