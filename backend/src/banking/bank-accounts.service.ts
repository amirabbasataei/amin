import { Inject, Injectable } from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import { KycService, type Origin } from "../kyc/kyc.service";
import { BANKING } from "../kyc/kyc.config";
import { BANK_INQUIRY, ProviderUnavailableError, type BankInquiry } from "../kyc/ports";
import { ownerMatches } from "../kyc/persian-name";
import { Clock } from "../platform/clock/clock";
import { Db } from "../platform/db/db";
import { DomainError } from "../platform/errors/domain-error";
import { KV_STORE, type KvStore } from "../platform/kv/kv";
import { checkIban, maskIban } from "./iban";

interface BankAccountRow {
  id: string;
  user_id: string;
  iban: string;
  bank_code: string;
  bank_name: string;
  owner_name_inquiry: string;
  verified_at: Date;
  created_at: Date;
}

const COLUMNS =
  "id, user_id, iban, bank_code, bank_name, owner_name_inquiry, verified_at, created_at";

export function toBankAccountView(row: BankAccountRow) {
  return {
    id: row.id,
    iban: maskIban(row.iban),
    bankCode: row.bank_code,
    bankName: row.bank_name,
    ownerName: row.owner_name_inquiry,
    verifiedAt: row.verified_at.toISOString(),
    createdAt: row.created_at.toISOString(),
  };
}

/**
 * Bank accounts (DEVELOPMENT_PLAN.md Phase 10, audit A12/A13). An account is stored only when the bank's
 * own answer says its owner is the customer's verified name; the customer never declares an account
 * verified. Rows are filtered by `user_id` on every query, so another customer's id is simply "not found".
 */
@Injectable()
export class BankAccountsService {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(KV_STORE) private readonly kv: KvStore,
    @Inject(KycService) private readonly kyc: KycService,
    @Inject(BANK_INQUIRY) private readonly inquiry: BankInquiry,
  ) {}

  async list(userId: string) {
    const res = await this.db.query<BankAccountRow>(
      `SELECT ${COLUMNS} FROM bank_accounts WHERE user_id = $1 AND deleted_at IS NULL ORDER BY created_at, id`,
      [userId],
    );
    return res.rows.map(toBankAccountView);
  }

  async add(userId: string, ibanInput: string, origin: Origin) {
    const who = await this.kyc.verifiedName(userId);
    if (!who) throw new DomainError("KYC_REQUIRED", undefined, { required: 1, current: 0 });

    const checked = checkIban(ibanInput);
    if (!checked.ok || !checked.bankCode || !checked.bankName) {
      throw new DomainError("IBAN_INVALID", undefined, { reason: checked.problem ?? "shape" });
    }
    const { iban, bankCode, bankName } = checked;

    const existing = await this.db.query<{ iban: string }>(
      "SELECT iban FROM bank_accounts WHERE user_id = $1 AND deleted_at IS NULL",
      [userId],
    );
    if (existing.rows.some((r) => r.iban === iban)) throw new DomainError("BANK_ACCOUNT_EXISTS");
    if (existing.rows.length >= BANKING.maxAccounts) throw new DomainError("BANK_ACCOUNT_LIMIT");

    const key = `bank:inq:${userId}`;
    const count = await this.kv.incr(key, BANKING.inquiries.windowMs);
    if (count > BANKING.inquiries.max) {
      const left = (await this.kv.ttlMs(key)) ?? BANKING.inquiries.windowMs;
      throw new DomainError("RATE_LIMITED", undefined, {
        retryAfterSeconds: Math.max(1, Math.ceil(left / 1000)),
      });
    }

    let owner: { ownerName: string; active: boolean } | null;
    try {
      owner = await this.inquiry.inquireIban(iban);
    } catch (err) {
      if (err instanceof ProviderUnavailableError)
        throw new DomainError("KYC_PROVIDER_UNAVAILABLE");
      throw err;
    }
    if (!owner || !owner.active) {
      await this.rejected(userId, bankCode, owner ? "ACCOUNT_INACTIVE" : "NOT_FOUND", origin);
      throw new DomainError("IBAN_NOT_FOUND", undefined, {
        reason: owner ? "inactive" : "unknown",
      });
    }
    if (!ownerMatches(who, owner.ownerName)) {
      // The owner name of a stranger is not stored or logged; the audit row keeps only the bank.
      await this.rejected(userId, bankCode, "OWNER_MISMATCH", origin);
      throw new DomainError("BANK_OWNER_MISMATCH");
    }

    const now = this.clock.now();
    try {
      return await this.db.withTransaction(async (tx) => {
        // Serialize this customer's additions so the limit cannot be passed by two parallel requests.
        await tx.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [userId]);
        const live = await tx.query<{ n: string }>(
          "SELECT count(*) AS n FROM bank_accounts WHERE user_id = $1 AND deleted_at IS NULL",
          [userId],
        );
        if (Number(live.rows[0]?.n ?? 0) >= BANKING.maxAccounts) {
          throw new DomainError("BANK_ACCOUNT_LIMIT");
        }
        const res = await tx.query<BankAccountRow>(
          `INSERT INTO bank_accounts (user_id, iban, bank_code, bank_name, owner_name_inquiry, match_status,
                                      verified_at, created_at)
           VALUES ($1, $2, $3, $4, $5, 'matched', $6, $6) RETURNING ${COLUMNS}`,
          [userId, iban, bankCode, bankName, owner.ownerName, now],
        );
        const row = res.rows[0];
        if (!row) throw new Error("bank account insert returned no row");
        await this.audit.record(
          {
            actor: { kind: "user", id: userId },
            action: "bank_account.added",
            target: { kind: "bank_account", id: row.id },
            after: { bankCode, ibanMasked: maskIban(iban) },
            ...origin,
          },
          tx,
        );
        return toBankAccountView(row);
      });
    } catch (err) {
      if ((err as { code?: string } | null)?.code === "23505")
        throw new DomainError("BANK_ACCOUNT_EXISTS");
      throw err;
    }
  }

  async remove(userId: string, id: string, origin: Origin): Promise<void> {
    const now = this.clock.now();
    await this.db.withTransaction(async (tx) => {
      const res = await tx.query<BankAccountRow>(
        `UPDATE bank_accounts SET deleted_at = $3
          WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL RETURNING ${COLUMNS}`,
        [id, userId, now],
      );
      const row = res.rows[0];
      // Someone else's account and a missing one look the same.
      if (!row) throw new DomainError("NOT_FOUND");
      await this.audit.record(
        {
          actor: { kind: "user", id: userId },
          action: "bank_account.removed",
          target: { kind: "bank_account", id },
          before: { bankCode: row.bank_code, ibanMasked: maskIban(row.iban) },
          ...origin,
        },
        tx,
      );
    });
  }

  private async rejected(userId: string, bankCode: string, reason: string, origin: Origin) {
    await this.audit.record({
      actor: { kind: "user", id: userId },
      action: "bank_account.rejected",
      target: { kind: "user", id: userId },
      after: { bankCode, reason },
      ...origin,
    });
  }
}
