import { createHash } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { Pool } from "pg";
import { PG_POOL } from "../../database/database.module";
import { Clock } from "../clock/clock";
import { DomainError } from "../errors/domain-error";

export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
/** An `in_progress` row older than this belongs to a request that died; its key may be reused. */
export const IDEMPOTENCY_STALE_MS = 60 * 1000;

export type IdempotencyBegin = { kind: "new" } | { kind: "replay"; status: number; body: unknown };

/** JSON with object keys sorted, so `{a,b}` and `{b,a}` hash the same. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value ?? null, (_k, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

/** Hash of what the caller asked for: the same key with a different request must not replay. */
export function httpRequestHash(method: string, url: string, body: unknown): string {
  return createHash("sha256")
    .update(`${method.toUpperCase()}\n${url}\n${canonicalJson(body)}`)
    .digest("hex");
}

/**
 * Stores the response of each mutation under (scope, Idempotency-Key). Only successful responses are
 * stored: a failed request releases its key so the client can retry, and money movement is protected
 * underneath by the ledger's own key (derived from this one).
 */
@Injectable()
export class IdempotencyService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  async begin(scope: string, key: string, requestHash: string): Promise<IdempotencyBegin> {
    // Another request may release the key between our insert and our read; retry a couple of times.
    for (let attempt = 0; attempt < 3; attempt++) {
      const now = this.clock.now();
      const claimed = await this.pool.query(
        `INSERT INTO http_idempotency (scope, key, request_hash, state, created_at, expires_at)
         VALUES ($1, $2, $3, 'in_progress', $4, $5)
         ON CONFLICT (scope, key) DO UPDATE
           SET request_hash = EXCLUDED.request_hash, state = 'in_progress',
               response_status = NULL, response_body = NULL,
               created_at = EXCLUDED.created_at, expires_at = EXCLUDED.expires_at
           WHERE http_idempotency.expires_at <= $4
              OR (http_idempotency.state = 'in_progress' AND http_idempotency.created_at <= $6)
         RETURNING 1`,
        [
          scope,
          key,
          requestHash,
          now,
          new Date(now.getTime() + IDEMPOTENCY_TTL_MS),
          new Date(now.getTime() - IDEMPOTENCY_STALE_MS),
        ],
      );
      if (claimed.rowCount === 1) return { kind: "new" };

      const existing = await this.pool.query<{
        request_hash: string;
        state: "in_progress" | "completed";
        response_status: number | null;
        response_body: unknown;
      }>(
        "SELECT request_hash, state, response_status, response_body FROM http_idempotency WHERE scope = $1 AND key = $2",
        [scope, key],
      );
      const row = existing.rows[0];
      if (!row) continue;
      if (row.request_hash !== requestHash) throw new DomainError("IDEMPOTENCY_KEY_REUSED");
      if (row.state === "in_progress") {
        throw new DomainError("IDEMPOTENCY_IN_PROGRESS", undefined, { retryAfterSeconds: 1 });
      }
      return { kind: "replay", status: row.response_status ?? 200, body: row.response_body };
    }
    throw new DomainError("IDEMPOTENCY_IN_PROGRESS", undefined, { retryAfterSeconds: 1 });
  }

  async complete(scope: string, key: string, status: number, body: unknown): Promise<void> {
    await this.pool.query(
      `UPDATE http_idempotency SET state = 'completed', response_status = $3, response_body = $4
       WHERE scope = $1 AND key = $2`,
      [scope, key, status, JSON.stringify(body ?? null)],
    );
  }

  /** Releases a key whose request failed, so the client may retry with the same key. */
  async abandon(scope: string, key: string): Promise<void> {
    await this.pool.query(
      "DELETE FROM http_idempotency WHERE scope = $1 AND key = $2 AND state = 'in_progress'",
      [scope, key],
    );
  }

  /** For the housekeeping worker (later phase). */
  async purgeExpired(): Promise<number> {
    const r = await this.pool.query("DELETE FROM http_idempotency WHERE expires_at <= $1", [
      this.clock.now(),
    ]);
    return r.rowCount ?? 0;
  }
}
