import { Inject, Injectable } from "@nestjs/common";
import { CatalogService } from "../catalog/catalog.service";
import { Clock } from "../platform/clock/clock";
import { tehranDayStart, tehranNextDayStart } from "../platform/clock/tehran";
import { Db, type Queryable } from "../platform/db/db";
import { DomainError } from "../platform/errors/domain-error";
import { evaluate } from "./policy.engine";
import {
  LIMIT_EXEMPT_OPS,
  WITHDRAW_OP,
  type PocketPolicy,
  type PolicyContext,
  type PolicyIntent,
  type PolicyResult,
  type ProductId,
} from "./policy.types";

/** Operation statuses that no longer count towards a day's limits (the money never moved, or came back). */
const UNCOUNTED_STATUSES = ["failed", "cancelled", "expired", "rejected"];
const PRODUCTS: readonly ProductId[] = ["kif", "amian", "qatreh", "gold"];

/**
 * Loads the inputs of the rules from the database and the clock, and runs the pure engine on them.
 * Operations (Phases 15+) call `loadContext` and `require` **inside** the transaction that posts the money,
 * after `lockOwnerLimits`, so two simultaneous requests cannot both pass the same daily limit.
 */
@Injectable()
export class PolicyService {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(CatalogService) private readonly catalog: CatalogService,
  ) {}

  /**
   * Everything `evaluate` reads, for one customer, as of now. Money values are rial minor units.
   * Inputs that do not exist yet are fixed at their "nothing special" value, with the phase that adds them:
   * the migration stage (Phase 28: every account is `done` until then) and freezes (Phase 19: a freeze is a
   * ledger move into the `blocked` state, which already reads as `FUNDS_FROZEN` through the holding).
   */
  async loadContext(
    userId: string,
    ownerId: string,
    db: Queryable = this.db,
  ): Promise<PolicyContext> {
    const now = this.clock.now();
    const dayStart = tehranDayStart(now);
    const dayEnd = tehranNextDayStart(now);

    const user = await db.query<{ kyc_level: number; status: PolicyContext["accountStatus"] }>(
      "SELECT kyc_level, status FROM users WHERE id = $1",
      [userId],
    );
    const u = user.rows[0];
    if (!u) throw new DomainError("UNAUTHENTICATED");

    // One after another on purpose: `db` may be a single pinned connection (a transaction), which must not
    // run queries concurrently.
    const limits = await this.limitsFor(db, u.kyc_level, now);
    const usage = await db.query<{ tx: string; withdraw: string }>(
      `SELECT COALESCE(SUM(amount_rial_minor) FILTER (WHERE type = $5), 0) AS withdraw,
              COALESCE(SUM(amount_rial_minor) FILTER (WHERE type <> $5 AND type <> ALL($6::text[])), 0) AS tx
         FROM operations
        WHERE owner_id = $1 AND created_at >= $2 AND created_at < $3
          AND status <> ALL($4::text[])`,
      [ownerId, dayStart, dayEnd, UNCOUNTED_STATUSES, WITHDRAW_OP, LIMIT_EXEMPT_OPS],
    );
    const banks = await db.query<{ id: string }>(
      "SELECT id FROM bank_accounts WHERE user_id = $1 AND deleted_at IS NULL",
      [userId],
    );
    const pockets = await db.query<{
      id: string;
      kind: PocketPolicy["kind"];
      locked_until: Date | null;
    }>("SELECT id, kind, locked_until FROM pockets WHERE owner_id = $1", [ownerId]);
    const flags = await db.query<{ key: string }>("SELECT key FROM feature_flags WHERE enabled");
    const assets = await this.catalog.assets(db, now);

    const outages = new Set<ProductId>();
    for (const { key } of flags.rows) {
      const product = PRODUCTS.find((p) => key === `${p}.down`);
      if (product) outages.add(product);
    }
    const used = usage.rows[0];
    return {
      now,
      migrationStage: "done",
      accountStatus: u.status,
      productOutages: outages,
      kycLevel: u.kyc_level,
      limits,
      usedToday: {
        txMinor: BigInt(used?.tx ?? "0"),
        withdrawMinor: BigInt(used?.withdraw ?? "0"),
      },
      bankAccountIds: new Set(banks.rows.map((b) => b.id)),
      pockets: new Map(
        pockets.rows.map((p) => [p.id, { kind: p.kind, lockedUntil: p.locked_until }]),
      ),
      assets: new Map(assets.map((a) => [a.id, a])),
    };
  }

  /** The limits row in force for a level. Level 0 may do nothing, whatever the table says. */
  private async limitsFor(
    db: Queryable,
    level: number,
    now: Date,
  ): Promise<PolicyContext["limits"]> {
    if (level === 0) return { perTxMinor: 0n, dailyTxMinor: 0n, dailyWithdrawMinor: 0n };
    const res = await db.query<{
      per_tx_minor: string | null;
      daily_tx_minor: string;
      daily_withdraw_minor: string;
    }>(
      `SELECT per_tx_minor, daily_tx_minor, daily_withdraw_minor FROM kyc_limits
        WHERE level = $1 AND effective_from <= $2 ORDER BY effective_from DESC LIMIT 1`,
      [level, now],
    );
    const row = res.rows[0];
    if (!row) throw new Error(`no kyc_limits row for level ${level}: run seed:reference`);
    return {
      perTxMinor: row.per_tx_minor === null ? null : BigInt(row.per_tx_minor),
      dailyTxMinor: BigInt(row.daily_tx_minor),
      dailyWithdrawMinor: BigInt(row.daily_withdraw_minor),
    };
  }

  evaluate(ctx: PolicyContext, intent: PolicyIntent): PolicyResult {
    return evaluate(ctx, intent);
  }

  /** Runs the rules and throws the refusal as a `DomainError` (problem+json with `code` and `params`). */
  require(ctx: PolicyContext, intent: PolicyIntent): void {
    const result = evaluate(ctx, intent);
    if (!result.ok) throw new DomainError(result.code, undefined, result.params);
  }

  /**
   * Serializes this customer's limit-checked operations for the rest of the transaction. Take it before
   * `loadContext` in the transaction that records the operation, so "used today" cannot change between the
   * check and the write.
   */
  async lockOwnerLimits(tx: Queryable, ownerId: string): Promise<void> {
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`limits:${ownerId}`]);
  }
}
