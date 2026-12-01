import { Inject, Injectable, Logger } from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import { Clock } from "../platform/clock/clock";
import { CryptoService } from "../platform/crypto/crypto.service";
import { Db, type Queryable } from "../platform/db/db";
import { DomainError } from "../platform/errors/domain-error";
import { KV_STORE, type KvStore } from "../platform/kv/kv";
import { PLATFORM_CONFIG, type PlatformConfig } from "../platform/platform.config";
import { KYC } from "./kyc.config";
import { isValidNationalId, maskNationalId } from "./national-id";
import {
  IDENTITY_INQUIRY,
  KYC_PROVIDER,
  ProviderUnavailableError,
  type IdentityInquiry,
  type JalaliBirthDate,
  type KycCaseDecision,
  type KycProvider,
} from "./ports";

export interface Origin {
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

interface KycUserRow {
  id: string;
  phone_e164: string;
  first_name: string | null;
  last_name: string | null;
  kyc_level: number;
  status: string;
  national_id_enc: string | null;
  identity_verified_at: Date | null;
}

interface CaseRow {
  id: string;
  user_id: string;
  level: number;
  provider: string;
  provider_ref: string | null;
  redirect_url: string | null;
  status: "pending" | "approved" | "rejected" | "expired";
  reason_code: string | null;
  created_at: Date;
  decided_at: Date | null;
}

const CASE_COLUMNS =
  "id, user_id, level, provider, provider_ref, redirect_url, status, reason_code, created_at, decided_at";

const seconds = (ms: number) => Math.max(1, Math.ceil(ms / 1000));

function isUnique(err: unknown, constraintLike: string): boolean {
  const e = err as { code?: string; constraint?: string } | null;
  return e?.code === "23505" && (e.constraint ?? "").includes(constraintLike);
}

export function toCaseView(row: CaseRow) {
  return {
    id: row.id,
    level: row.level,
    status: row.status,
    reasonCode: row.reason_code,
    redirectUrl: row.redirect_url,
    createdAt: row.created_at.toISOString(),
    decidedAt: row.decided_at ? row.decided_at.toISOString() : null,
  };
}

/**
 * KYC (DEVELOPMENT_PLAN.md Phase 10, audit A11). The customer never sets their own level: level 1 is
 * reached by the identity check (national ID + Shahkar match + registry name), levels 2 and 3 by a
 * provider case that is decided by the provider, not by anything the customer sends.
 *
 * Provider calls happen outside database transactions (they can be slow and cannot be rolled back); a
 * transaction only records the outcome.
 */
@Injectable()
export class KycService {
  private readonly log = new Logger(KycService.name);

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(CryptoService) private readonly crypto: CryptoService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(KV_STORE) private readonly kv: KvStore,
    @Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig,
    @Inject(IDENTITY_INQUIRY) private readonly identityInquiry: IdentityInquiry,
    @Inject(KYC_PROVIDER) private readonly provider: KycProvider,
  ) {}

  private get providerName(): string {
    return this.config.env.KYC_PROVIDER;
  }

  private async loadUser(userId: string, tx?: Queryable, lock = false): Promise<KycUserRow> {
    const q = tx ?? this.db;
    const res = await q.query<KycUserRow>(
      `SELECT id, phone_e164, first_name, last_name, kyc_level, status, national_id_enc, identity_verified_at
         FROM users WHERE id = $1${lock ? " FOR UPDATE" : ""}`,
      [userId],
    );
    const row = res.rows[0];
    if (!row) throw new DomainError("UNAUTHENTICATED");
    return row;
  }

  private nationalIdOf(user: KycUserRow): string {
    if (!user.national_id_enc) throw new Error("user has no national ID on file");
    return this.crypto.decrypt(user.national_id_enc, `user:${user.id}:national_id`);
  }

  private async limit(key: string, rule: { max: number; windowMs: number }): Promise<void> {
    const count = await this.kv.incr(key, rule.windowMs);
    if (count > rule.max) {
      const left = (await this.kv.ttlMs(key)) ?? rule.windowMs;
      throw new DomainError("RATE_LIMITED", undefined, { retryAfterSeconds: seconds(left) });
    }
  }

  // ---- reads ---------------------------------------------------------------------------------------

  async status(userId: string) {
    const user = await this.loadUser(userId);
    const cases = await this.db.query<CaseRow>(
      `SELECT ${CASE_COLUMNS} FROM kyc_cases WHERE user_id = $1 ORDER BY created_at DESC, id LIMIT 20`,
      [userId],
    );
    const verified = user.identity_verified_at !== null;
    const next = user.kyc_level >= 3 ? null : user.kyc_level + 1;
    const open =
      next !== null && cases.rows.some((c) => c.level === next && c.status === "pending");
    return {
      level: user.kyc_level,
      identity: {
        verified,
        nationalId: verified ? maskNationalId(this.nationalIdOf(user)) : null,
        firstName: user.first_name,
        lastName: user.last_name,
      },
      nextLevel: next,
      canStartNext: next !== null && !open,
      cases: cases.rows.map(toCaseView),
    };
  }

  /** The limits row in force for the customer's level. Level 0 may do nothing. */
  async limits(userId: string) {
    const user = await this.loadUser(userId);
    if (user.kyc_level === 0) {
      return {
        level: 0,
        perTxMinor: "0",
        dailyTxMinor: "0",
        dailyWithdrawMinor: "0",
        effectiveFrom: null,
      };
    }
    const res = await this.db.query<{
      per_tx_minor: string | null;
      daily_tx_minor: string;
      daily_withdraw_minor: string;
      effective_from: Date;
    }>(
      `SELECT per_tx_minor, daily_tx_minor, daily_withdraw_minor, effective_from
         FROM kyc_limits WHERE level = $1 AND effective_from <= $2
        ORDER BY effective_from DESC LIMIT 1`,
      [user.kyc_level, this.clock.now()],
    );
    const row = res.rows[0];
    if (!row) throw new Error(`no kyc_limits row for level ${user.kyc_level}: run seed:reference`);
    return {
      level: user.kyc_level,
      perTxMinor: row.per_tx_minor,
      dailyTxMinor: row.daily_tx_minor,
      dailyWithdrawMinor: row.daily_withdraw_minor,
      effectiveFrom: row.effective_from.toISOString(),
    };
  }

  // ---- level 1: identity ---------------------------------------------------------------------------

  async verifyIdentity(
    userId: string,
    input: { nationalId: string; birthDate: JalaliBirthDate },
    origin: Origin,
  ) {
    const user = await this.loadUser(userId);
    if (user.identity_verified_at) throw new DomainError("KYC_ALREADY_VERIFIED");
    if (!isValidNationalId(input.nationalId)) throw new DomainError("NATIONAL_ID_INVALID");
    await this.limit(`kyc:id:${userId}`, KYC.identityAttempts);

    // Shahkar first: only whoever holds this mobile number learns anything about the ID, so "this ID is
    // already registered here" below cannot be used to probe other people's IDs.
    let mobileMatches: boolean;
    let person: { firstName: string; lastName: string } | null = null;
    try {
      mobileMatches = await this.identityInquiry.matchMobile(input.nationalId, user.phone_e164);
      if (mobileMatches)
        person = await this.identityInquiry.lookupName(input.nationalId, input.birthDate);
    } catch (err) {
      throw this.providerFailure(err);
    }
    if (!mobileMatches || !person) {
      const reasonCode = mobileMatches ? "REGISTRY_MISMATCH" : "MOBILE_MISMATCH";
      await this.recordRejectedIdentity(userId, reasonCode, origin);
      throw new DomainError("KYC_IDENTITY_MISMATCH", undefined, { reason: reasonCode });
    }

    const hash = this.crypto.hmac("national-id", input.nationalId);
    const sealed = this.crypto.encrypt(input.nationalId, `user:${userId}:national_id`);
    const now = this.clock.now();
    const fullName = `${person.firstName} ${person.lastName}`.trim();
    try {
      await this.db.withTransaction(async (tx) => {
        const locked = await this.loadUser(userId, tx, true);
        if (locked.identity_verified_at) throw new DomainError("KYC_ALREADY_VERIFIED");
        await tx.query(
          `UPDATE users
              SET national_id_hash = $2, national_id_enc = $3, first_name = $4, last_name = $5,
                  full_name = $6, identity_verified_at = $7, kyc_level = GREATEST(kyc_level, 1)
            WHERE id = $1`,
          [userId, hash, sealed, person.firstName, person.lastName, fullName, now],
        );
        await tx.query(
          `INSERT INTO kyc_cases (user_id, level, provider, status, created_at, updated_at, decided_at)
           VALUES ($1, 1, $2, 'approved', $3, $3, $3)`,
          [userId, this.providerName, now],
        );
        await this.audit.record(
          {
            actor: { kind: "user", id: userId },
            action: "kyc.identity_verified",
            target: { kind: "user", id: userId },
            before: { kycLevel: locked.kyc_level },
            after: { kycLevel: Math.max(locked.kyc_level, 1) },
            ...origin,
          },
          tx,
        );
      });
    } catch (err) {
      if (isUnique(err, "national_id_hash")) throw new DomainError("KYC_IDENTITY_IN_USE");
      throw err;
    }
    return { level: 1, firstName: person.firstName, lastName: person.lastName };
  }

  private async recordRejectedIdentity(userId: string, reasonCode: string, origin: Origin) {
    const now = this.clock.now();
    await this.db.withTransaction(async (tx) => {
      await tx.query(
        `INSERT INTO kyc_cases (user_id, level, provider, status, reason_code, created_at, updated_at, decided_at)
         VALUES ($1, 1, $2, 'rejected', $3, $4, $4, $4)`,
        [userId, this.providerName, reasonCode, now],
      );
      await this.audit.record(
        {
          actor: { kind: "user", id: userId },
          action: "kyc.identity_failed",
          target: { kind: "user", id: userId },
          after: { reason: reasonCode },
          ...origin,
        },
        tx,
      );
    });
  }

  // ---- levels 2 and 3: provider cases --------------------------------------------------------------

  async startCase(userId: string, level: 2 | 3, origin: Origin) {
    const user = await this.loadUser(userId);
    if (!user.identity_verified_at || user.kyc_level < level - 1) {
      throw new DomainError("KYC_PREREQUISITE", undefined, {
        required: level - 1,
        current: user.kyc_level,
      });
    }
    if (user.kyc_level >= level) throw new DomainError("KYC_ALREADY_VERIFIED");
    await this.limit(`kyc:start:${userId}`, KYC.caseStarts);

    const now = this.clock.now();
    let caseId: string;
    try {
      caseId = await this.db.withTransaction(async (tx) => {
        const res = await tx.query<{ id: string }>(
          `INSERT INTO kyc_cases (user_id, level, provider, status, created_at, updated_at)
           VALUES ($1, $2, $3, 'pending', $4, $4) RETURNING id`,
          [userId, level, this.providerName, now],
        );
        const id = res.rows[0]?.id;
        if (!id) throw new Error("kyc case insert returned no row");
        await this.audit.record(
          {
            actor: { kind: "user", id: userId },
            action: "kyc.case_started",
            target: { kind: "kyc_case", id },
            after: { level },
            ...origin,
          },
          tx,
        );
        return id;
      });
    } catch (err) {
      if (isUnique(err, "kyc_cases_one_open")) throw new DomainError("KYC_CASE_OPEN");
      throw err;
    }

    try {
      const started = await this.provider.startCase({
        caseId,
        level,
        subject: {
          nationalId: this.nationalIdOf(user),
          mobileE164: user.phone_e164,
          firstName: user.first_name ?? "",
          lastName: user.last_name ?? "",
        },
      });
      await this.db.query(
        "UPDATE kyc_cases SET provider_ref = $2, redirect_url = $3, updated_at = $4 WHERE id = $1",
        [caseId, started.providerRef, started.redirectUrl, this.clock.now()],
      );
    } catch (err) {
      // The provider never accepted it: free the slot so the customer can try again.
      await this.db.query(
        `UPDATE kyc_cases SET status = 'expired', reason_code = 'PROVIDER_UNAVAILABLE', updated_at = $2, decided_at = $2
          WHERE id = $1 AND status = 'pending'`,
        [caseId, this.clock.now()],
      );
      throw this.providerFailure(err);
    }
    const row = await this.db.query<CaseRow>(
      `SELECT ${CASE_COLUMNS} FROM kyc_cases WHERE id = $1`,
      [caseId],
    );
    const created = row.rows[0];
    if (!created) throw new Error("kyc case vanished");
    return toCaseView(created);
  }

  /**
   * Re-reads one case from the provider and applies a final decision. The webhook and the poller both
   * come here, so a forged or replayed webhook can only cause a status check, never a decision.
   * Returns whether a case with that reference exists.
   */
  async refreshByProviderRef(providerRef: string): Promise<boolean> {
    const found = await this.db.query<CaseRow>(
      `SELECT ${CASE_COLUMNS} FROM kyc_cases WHERE provider = $1 AND provider_ref = $2`,
      [this.providerName, providerRef],
    );
    const row = found.rows[0];
    if (!row) return false;
    if (row.status !== "pending") return true;
    let answer: Awaited<ReturnType<KycProvider["getCase"]>>;
    try {
      answer = await this.provider.getCase(providerRef);
    } catch (err) {
      throw this.providerFailure(err);
    }
    if (answer.status !== "pending") {
      await this.applyDecision(
        row.id,
        answer.status,
        answer.reasonCode ?? null,
        answer.payload ?? null,
      );
    }
    return true;
  }

  private async applyDecision(
    caseId: string,
    decision: Exclude<KycCaseDecision, "pending">,
    reasonCode: string | null,
    payload: Record<string, unknown> | null,
  ) {
    const now = this.clock.now();
    await this.db.withTransaction(async (tx) => {
      const res = await tx.query<CaseRow>(
        `SELECT ${CASE_COLUMNS} FROM kyc_cases WHERE id = $1 FOR UPDATE`,
        [caseId],
      );
      const row = res.rows[0];
      // Decided already (a racing webhook and poller): the first one wins, the second does nothing.
      if (!row || row.status !== "pending") return;
      const sealed = payload
        ? this.crypto.encrypt(JSON.stringify(payload), `kyc_case:${caseId}`)
        : null;
      await tx.query(
        `UPDATE kyc_cases SET status = $2, reason_code = $3, result_enc = $4, updated_at = $5, decided_at = $5
          WHERE id = $1`,
        [
          caseId,
          decision,
          decision === "rejected" ? (reasonCode ?? "REJECTED") : null,
          sealed,
          now,
        ],
      );
      let before: number | null = null;
      let after: number | null = null;
      if (decision === "approved") {
        const user = await this.loadUser(row.user_id, tx, true);
        before = user.kyc_level;
        after = Math.max(user.kyc_level, row.level);
        if (after !== before) {
          await tx.query("UPDATE users SET kyc_level = $2 WHERE id = $1", [row.user_id, after]);
        }
      }
      await this.audit.record(
        {
          actor: { kind: "system" },
          action: "kyc.case_decided",
          target: { kind: "kyc_case", id: caseId },
          after: { userId: row.user_id, level: row.level, decision },
        },
        tx,
      );
      if (before !== null && after !== null && after !== before) {
        await this.audit.record(
          {
            actor: { kind: "system" },
            action: "kyc.level_changed",
            target: { kind: "user", id: row.user_id },
            before: { kycLevel: before },
            after: { kycLevel: after },
          },
          tx,
        );
      }
    });
  }

  /** One poller tick: asks the provider about waiting cases and gives up on stale ones. */
  async pollPending(): Promise<number> {
    const now = this.clock.now();
    await this.db.query(
      `UPDATE kyc_cases SET status = 'expired', reason_code = 'NOT_ACCEPTED', updated_at = $1, decided_at = $1
        WHERE status = 'pending' AND provider_ref IS NULL AND created_at < $2`,
      [now, new Date(now.getTime() - KYC.unacceptedCaseMs)],
    );
    await this.db.query(
      `UPDATE kyc_cases SET status = 'expired', reason_code = 'TIMEOUT', updated_at = $1, decided_at = $1
        WHERE status = 'pending' AND created_at < $2`,
      [now, new Date(now.getTime() - KYC.pendingCaseMs)],
    );
    const waiting = await this.db.query<{ provider_ref: string }>(
      `SELECT provider_ref FROM kyc_cases
        WHERE status = 'pending' AND provider = $1 AND provider_ref IS NOT NULL
        ORDER BY created_at LIMIT $2`,
      [this.providerName, KYC.pollBatch],
    );
    for (const { provider_ref } of waiting.rows) {
      try {
        await this.refreshByProviderRef(provider_ref);
      } catch (err) {
        this.log.warn(
          `kyc poll failed for one case: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    return waiting.rows.length;
  }

  /** The verified name of a customer, for the bank-account owner check. Null before level 1. */
  async verifiedName(
    userId: string,
    tx?: Queryable,
  ): Promise<{ firstName: string; lastName: string; level: number } | null> {
    const user = await this.loadUser(userId, tx);
    if (!user.identity_verified_at || !user.first_name || !user.last_name) return null;
    return { firstName: user.first_name, lastName: user.last_name, level: user.kyc_level };
  }

  /** A provider outage becomes a 503 the front-end can explain; anything else is a bug and passes through. */
  providerFailure(err: unknown): Error {
    if (err instanceof ProviderUnavailableError) {
      this.log.warn(`provider unavailable: ${err.message}`);
      return new DomainError("KYC_PROVIDER_UNAVAILABLE");
    }
    return err instanceof Error ? err : new Error(String(err));
  }
}
