import { Inject, Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PG_POOL } from "../database/database.module";
import { Clock } from "../platform/clock/clock";
import { withTransaction, type Queryable, type TxPool } from "../platform/db/db";
import { REDACTED_KEYS } from "../platform/http/logging";
import { canonicalJson } from "../platform/idempotency/idempotency.service";

export type ActorKind = "user" | "staff" | "system";

export interface AuditEntry {
  actor: { kind: ActorKind; id?: string | null };
  /** Dotted verb, e.g. `auth.login`, `operation.withdraw.create`, `pii.reveal`. */
  action: string;
  target?: { kind: string; id?: string | null };
  /** State before and after a change. Keys on the redaction list are masked before storing. */
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

export const GENESIS_HASH = "0".repeat(64);
const REDACTED = "[redacted]";
/** Serializes writers so the chain has one order. Held until the writing transaction ends. */
const CHAIN_LOCK = 7_300_001n;
const VERIFY_BATCH = 1000;

export type ChainVerification =
  | { ok: true; rows: number; head: string }
  | { ok: false; rows: number; brokenAtSeq: string; reason: "prev_hash" | "hash" };

interface AuditRow {
  seq: string;
  at: Date;
  actor_kind: string;
  actor_id: string | null;
  action: string;
  target_kind: string | null;
  target_id: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  user_agent: string | null;
  request_id: string | null;
  prev_hash: string;
  hash: string;
}

/** Masks every key on the log redaction list (case-insensitive), at any depth. */
export function redact(value: unknown): unknown {
  const masked = new Set(REDACTED_KEYS.map((k) => k.toLowerCase()));
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v !== null && typeof v === "object") {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>).map(([k, x]) => [
          k,
          masked.has(k.toLowerCase()) ? REDACTED : walk(x),
        ]),
      );
    }
    return v;
  };
  return walk(value);
}

export function auditHash(prevHash: string, row: Omit<AuditRow, "seq" | "prev_hash" | "hash">) {
  return createHash("sha256")
    .update(
      canonicalJson([
        prevHash,
        row.at.toISOString(),
        row.actor_kind,
        row.actor_id,
        row.action,
        row.target_kind,
        row.target_id,
        row.before,
        row.after,
        row.ip,
        row.user_agent,
        row.request_id,
      ]),
    )
    .digest("hex");
}

/**
 * Append-only, hash-chained audit trail (DEVELOPMENT_PLAN.md section 5): each row stores the hash of the
 * one before it, so editing or removing a row in the middle breaks every hash after it. The database also
 * refuses UPDATE/DELETE/TRUNCATE and the app role has no such privilege.
 *
 * What the chain cannot show alone: rows cut off the end. Publish `head` somewhere the database owner
 * cannot write (a log sink or a signed daily snapshot, Phase 30) to cover that.
 */
@Injectable()
export class AuditService {
  constructor(
    @Inject(PG_POOL) private readonly pool: TxPool,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  /**
   * Appends one entry. Pass the caller's transaction so the audit row commits or rolls back with the
   * change it describes; without one it commits on its own. Writers queue on an advisory lock until
   * their transaction ends, so keep transactions that audit short.
   */
  async record(entry: AuditEntry, tx?: Queryable): Promise<{ seq: string; hash: string }> {
    if (!tx) return withTransaction(this.pool, (own) => this.append(own, entry));
    return this.append(tx, entry);
  }

  private async append(tx: Queryable, entry: AuditEntry) {
    await tx.query("SELECT pg_advisory_xact_lock($1)", [CHAIN_LOCK.toString()]);
    const last = await tx.query<{ hash: string }>(
      "SELECT hash FROM audit_log ORDER BY seq DESC LIMIT 1",
    );
    const prevHash = last.rows[0]?.hash ?? GENESIS_HASH;

    const row = {
      at: this.clock.now(),
      actor_kind: entry.actor.kind,
      actor_id: entry.actor.id ?? null,
      action: entry.action,
      target_kind: entry.target?.kind ?? null,
      target_id: entry.target?.id ?? null,
      // Normalise through JSON so what is hashed is exactly what jsonb will hand back.
      before:
        entry.before === undefined
          ? null
          : (JSON.parse(JSON.stringify(redact(entry.before))) as unknown),
      after:
        entry.after === undefined
          ? null
          : (JSON.parse(JSON.stringify(redact(entry.after))) as unknown),
      ip: entry.ip ?? null,
      user_agent: entry.userAgent ?? null,
      request_id: entry.requestId ?? null,
    };
    const hash = auditHash(prevHash, row);
    const res = await tx.query<{ seq: string }>(
      `INSERT INTO audit_log (at, actor_kind, actor_id, action, target_kind, target_id,
                              before, after, ip, user_agent, request_id, prev_hash, hash)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       RETURNING seq`,
      [
        row.at,
        row.actor_kind,
        row.actor_id,
        row.action,
        row.target_kind,
        row.target_id,
        JSON.stringify(row.before),
        JSON.stringify(row.after),
        row.ip,
        row.user_agent,
        row.request_id,
        prevHash,
        hash,
      ],
    );
    const seq = res.rows[0]?.seq;
    if (!seq) throw new Error("Audit insert returned no row");
    return { seq, hash };
  }

  /**
   * Walks the whole log in order and checks that every row links to the one before it and that its hash
   * still matches its content. Returns the first row that fails. Reads in batches (it can be slow on a large log).
   */
  async verifyChain(db: Queryable = this.pool): Promise<ChainVerification> {
    let expectedPrev = GENESIS_HASH;
    let after = "0";
    let rows = 0;
    for (;;) {
      const batch = await db.query<AuditRow>(
        "SELECT * FROM audit_log WHERE seq > $1 ORDER BY seq LIMIT $2",
        [after, VERIFY_BATCH],
      );
      if (batch.rows.length === 0) return { ok: true, rows, head: expectedPrev };
      for (const r of batch.rows) {
        if (r.prev_hash !== expectedPrev) {
          return { ok: false, rows, brokenAtSeq: r.seq, reason: "prev_hash" };
        }
        if (auditHash(r.prev_hash, r) !== r.hash) {
          return { ok: false, rows, brokenAtSeq: r.seq, reason: "hash" };
        }
        expectedPrev = r.hash;
        after = r.seq;
        rows++;
      }
    }
  }
}
