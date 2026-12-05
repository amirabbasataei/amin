import { Inject, Injectable } from "@nestjs/common";
import type { z } from "zod";
import { AuditService } from "../audit/audit.service";
import { CatalogService } from "../catalog/catalog.service";
import { SessionService, type SessionRecord } from "../identity/session.service";
import { CryptoService } from "../platform/crypto/crypto.service";
import { cursorAtSql, decodeCursor, toPage } from "../platform/db/cursor";
import { Db } from "../platform/db/db";
import { DomainError } from "../platform/errors/domain-error";
import type { Origin } from "../staff/staff-auth.service";
import type { StaffContext } from "../staff/staff.decorators";
import { TransactionsService } from "../wallet/transactions.service";
import { WalletService } from "../wallet/wallet.service";
import { DisputesService } from "./disputes.service";
import {
  localPhone,
  maskIbanForStaff,
  maskNameForStaff,
  maskNationalIdForStaff,
  maskPhoneForStaff,
} from "./masking";
import type { revealBody } from "./support.schemas";
import { parseUserQuery } from "./user-query";

interface UserRow {
  id: string;
  owner_id: string;
  phone_e164: string;
  full_name: string | null;
  kyc_level: number;
  status: "active" | "suspended" | "closed";
  legacy_amian_id: string | null;
  national_id_enc: string | null;
  identity_verified_at: Date | null;
  created_at: Date;
  cursor_at: string;
}

const SELECT = `SELECT u.id, o.id AS owner_id, u.phone_e164, u.full_name, u.kyc_level, u.status,
       u.legacy_amian_id, u.national_id_enc, u.identity_verified_at, u.created_at,
       ${cursorAtSql("u.created_at")}
  FROM users u
  JOIN owners o ON o.kind = 'user' AND o.ref_id = u.id`;

/** A search shows at most this many customers (a phone, ID or national ID matches one). */
const SEARCH_LIMIT = 20;
/** How many of the newest rows each section of the user view carries. */
const SECTION_LIMIT = 20;
const ACTIVITY_LIMIT = 50;

const listItem = (u: UserRow) => ({
  id: u.id,
  phoneMasked: maskPhoneForStaff(u.phone_e164),
  nameMasked: maskNameForStaff(u.full_name),
  kycLevel: u.kyc_level,
  status: u.status,
  createdAt: u.created_at.toISOString(),
});

const toSession = (s: { record: SessionRecord }) => ({
  id: s.record.id,
  createdAt: new Date(s.record.createdAt).toISOString(),
  userAgent: s.record.userAgent,
  ipHint: s.record.ipHint,
});

/**
 * The staff view of a customer (DEVELOPMENT_PLAN.md Phase 13, sections 6.1 and 6.4). Personal data leaves
 * the server masked; `reveal` is the one way to the full value, and it writes the audit row (who, what,
 * why, never the value) before it answers. Sections a role may not read are null, decided here from the
 * member's permissions, never by the browser.
 */
@Injectable()
export class SupportUsersService {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(CryptoService) private readonly crypto: CryptoService,
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(WalletService) private readonly wallet: WalletService,
    @Inject(TransactionsService) private readonly transactions: TransactionsService,
    @Inject(DisputesService) private readonly disputes: DisputesService,
  ) {}

  /** Without `q`: the newest customers, paged. With it: exact matches only, never a partial search. */
  async search(
    input: { q?: string | undefined; cursor?: string | undefined; limit: number },
    staff: StaffContext,
  ) {
    if (!input.q) {
      const cursor = input.cursor ? decodeCursor(input.cursor) : null;
      const res = await this.db.query<UserRow>(
        `${SELECT}
          WHERE ($1::timestamptz IS NULL OR (u.created_at, u.id) < ($1, $2::uuid))
          ORDER BY u.created_at DESC, u.id DESC
          LIMIT $3`,
        [cursor?.at ?? null, cursor?.id ?? null, input.limit + 1],
      );
      const { page, nextCursor } = toPage(res.rows, input.limit);
      return { items: page.map(listItem), nextCursor, searchedAs: null };
    }

    const query = parseUserQuery(input.q);
    // A reference leads to a customer through a transaction, so it needs the right to read transactions.
    if (query.transactionRef && !staff.permissions.has("tx.read")) {
      throw new DomainError("FORBIDDEN", undefined, { permission: "tx.read" });
    }
    if (query.kinds.length === 0) return { items: [], nextCursor: null, searchedAs: query.kinds };
    const nationalIdHash = query.nationalId
      ? this.crypto.hmac("national-id", query.nationalId)
      : null;
    const res = await this.db.query<UserRow>(
      `${SELECT}
        WHERE u.phone_e164 = $1
           OR u.national_id_hash = $2
           OR u.id = $3::uuid
           OR o.id IN (SELECT a.owner_id FROM ledger_transactions t
                         JOIN ledger_entries e ON e.transaction_id = t.id
                         JOIN accounts a ON a.id = e.account_id
                        WHERE t.ref = $4)
        ORDER BY u.created_at DESC, u.id DESC
        LIMIT $5`,
      [query.phone, nationalIdHash, query.userId, query.transactionRef, SEARCH_LIMIT],
    );
    return { items: res.rows.map(listItem), nextCursor: null, searchedAs: query.kinds };
  }

  /** Every section of the user view in one answer. */
  async detail(id: string, staff: StaffContext) {
    const u = await this.require(id);
    const may = (permission: string) => staff.permissions.has(permission);
    const overview = await this.wallet.overview({ userId: u.id, ownerId: u.owner_id });
    const { context } = overview;
    const assets = await this.catalog.assets();
    const cases = await this.db.query<{
      id: string;
      level: number;
      provider: string;
      status: "pending" | "approved" | "rejected" | "expired";
      reason_code: string | null;
      created_at: Date;
      decided_at: Date | null;
    }>(
      `SELECT id, level, provider, status, reason_code, created_at, decided_at
         FROM kyc_cases WHERE user_id = $1 ORDER BY created_at DESC, id LIMIT $2`,
      [u.id, SECTION_LIMIT],
    );
    const banks = await this.db.query<{
      id: string;
      iban: string;
      bank_name: string;
      owner_name_inquiry: string;
      verified_at: Date;
      created_at: Date;
      deleted_at: Date | null;
    }>(
      `SELECT id, iban, bank_name, owner_name_inquiry, verified_at, created_at, deleted_at
         FROM bank_accounts WHERE user_id = $1
        ORDER BY (deleted_at IS NOT NULL), created_at DESC, id LIMIT $2`,
      [u.id, SECTION_LIMIT],
    );
    const passkeys = await this.db.query<{
      id: string;
      name: string;
      created_at: Date;
      last_used_at: Date | null;
      revoked_at: Date | null;
    }>(
      `SELECT id, name, created_at, last_used_at, revoked_at FROM passkeys WHERE user_id = $1
        ORDER BY (revoked_at IS NOT NULL), created_at DESC, id LIMIT $2`,
      [u.id, SECTION_LIMIT],
    );

    return {
      profile: { ...listItem(u), legacyAmianLinked: u.legacy_amian_id !== null },
      identity: {
        verifiedAt: u.identity_verified_at?.toISOString() ?? null,
        nationalIdMasked: u.national_id_enc ? maskNationalIdForStaff(this.nationalId(u)) : null,
        limits: {
          perTxMinor: context.limits.perTxMinor?.toString(10) ?? null,
          dailyTxMinor: context.limits.dailyTxMinor.toString(10),
          dailyWithdrawMinor: context.limits.dailyWithdrawMinor.toString(10),
          usedTodayTxMinor: context.usedToday.txMinor.toString(10),
          usedTodayWithdrawMinor: context.usedToday.withdrawMinor.toString(10),
        },
        cases: cases.rows.map((c) => ({
          id: c.id,
          level: c.level,
          provider: c.provider,
          status: c.status,
          reasonCode: c.reason_code,
          createdAt: c.created_at.toISOString(),
          decidedAt: c.decided_at?.toISOString() ?? null,
        })),
      },
      wallet: {
        totals: overview.totals,
        pockets: overview.pockets.map((p) => ({
          id: p.id,
          kind: p.kind,
          code: p.code,
          name: p.name,
          goalMinor: p.goalMinor,
          lockedUntil: p.lockedUntil,
          valueMinor: p.valueMinor,
          complete: p.complete,
        })),
        holdings: overview.holdings.map((h) => ({
          id: h.id,
          pocketId: h.pocketId,
          assetId: h.assetId,
          state: h.state,
          amountMinor: h.amountMinor,
          unlockAt: h.unlockAt,
          valueMinor: h.valueMinor,
        })),
        assets: assets.map((a) => ({
          id: a.id,
          name: a.name,
          unit: a.unit,
          decimals: a.decimals,
        })),
      },
      bankAccounts: banks.rows.map((b) => ({
        id: b.id,
        ibanMasked: maskIbanForStaff(b.iban),
        bankName: b.bank_name,
        ownerNameMasked: maskNameForStaff(b.owner_name_inquiry),
        verifiedAt: b.verified_at.toISOString(),
        createdAt: b.created_at.toISOString(),
        deletedAt: b.deleted_at?.toISOString() ?? null,
      })),
      sessions: (await this.sessions.list(u.id)).map(toSession),
      passkeys: passkeys.rows.map((p) => ({
        id: p.id,
        name: p.name,
        createdAt: p.created_at.toISOString(),
        lastUsedAt: p.last_used_at?.toISOString() ?? null,
        revokedAt: p.revoked_at?.toISOString() ?? null,
      })),
      transactions: may("tx.read")
        ? await this.transactions.list({ ownerId: u.owner_id }, { limit: SECTION_LIMIT })
        : null,
      disputes: may("disputes.read")
        ? (await this.disputes.list({ userId: u.id, limit: SECTION_LIMIT })).items
        : null,
      activity: may("audit.read") ? await this.activity(u.id) : null,
    };
  }

  async userTransactions(id: string, page: { cursor?: string | undefined; limit: number }) {
    const u = await this.require(id);
    return this.transactions.list({ ownerId: u.owner_id }, page);
  }

  /**
   * The full value of one masked field. The audit row is committed first: if it cannot be written, nothing is
   * shown. It records who, whose, which field and why, never the value itself.
   */
  async reveal(
    id: string,
    input: z.output<typeof revealBody>,
    staff: StaffContext,
    origin: Origin,
  ) {
    const u = await this.require(id);
    const value = await this.fullValue(u, input);
    // Nothing to show (no verified identity, not this customer's account): there is nothing to record either,
    // and the request itself is already in the log with its outcome.
    if (value === null) throw new DomainError("NOT_FOUND", undefined, { field: input.field });
    await this.audit.record({
      actor: { kind: "staff", id: staff.staffId },
      action: "pii.reveal",
      target: { kind: "user", id: u.id },
      after: {
        field: input.field,
        reason: input.reason,
        ...(input.bankAccountId ? { bankAccountId: input.bankAccountId } : {}),
      },
      ...origin,
    });
    return { field: input.field, value };
  }

  async listSessions(id: string) {
    await this.require(id);
    return { sessions: (await this.sessions.list(id)).map(toSession) };
  }

  /**
   * Forces the customer to sign in again: every session, or one. It does not suspend the account. The audit
   * row is written first, so a session is never ended without a record of who asked and why.
   */
  async revokeSessions(
    id: string,
    sessionId: string | null,
    reason: string,
    staff: StaffContext,
    origin: Origin,
  ) {
    await this.require(id);
    const live = await this.sessions.list(id);
    const targets = sessionId ? live.filter((s) => s.record.id === sessionId) : live;
    if (sessionId && targets.length === 0) throw new DomainError("NOT_FOUND");
    await this.audit.record({
      actor: { kind: "staff", id: staff.staffId },
      action: "user.sessions_revoked",
      target: { kind: "user", id },
      after: { reason, count: targets.length, ...(sessionId ? { sessionId } : {}) },
      ...origin,
    });
    if (!sessionId) return { revoked: await this.sessions.revokeAll(id) };
    return { revoked: (await this.sessions.revokeById(id, sessionId)) ? 1 : 0 };
  }

  private async require(id: string): Promise<UserRow> {
    const res = await this.db.query<UserRow>(`${SELECT} WHERE u.id = $1`, [id]);
    const row = res.rows[0];
    if (!row) throw new DomainError("NOT_FOUND");
    return row;
  }

  private nationalId(u: UserRow): string {
    if (!u.national_id_enc) throw new Error("user has no national ID on file");
    return this.crypto.decrypt(u.national_id_enc, `user:${u.id}:national_id`);
  }

  private async fullValue(u: UserRow, input: z.output<typeof revealBody>): Promise<string | null> {
    switch (input.field) {
      case "phone":
        return localPhone(u.phone_e164);
      case "fullName":
        return u.full_name;
      case "nationalId":
        return u.national_id_enc ? this.nationalId(u) : null;
      case "iban": {
        const res = await this.db.query<{ iban: string }>(
          "SELECT iban FROM bank_accounts WHERE id = $1 AND user_id = $2",
          [input.bankAccountId, u.id],
        );
        return res.rows[0]?.iban ?? null;
      }
    }
  }

  /** The newest audit entries the customer made or that were made about them. */
  private async activity(userId: string) {
    const res = await this.db.query<{
      seq: string;
      at: Date;
      actor_kind: "user" | "staff" | "system";
      actor_name: string | null;
      action: string;
      after: unknown;
      ip: string | null;
    }>(
      `SELECT l.seq::text AS seq, l.at, l.actor_kind, s.full_name AS actor_name, l.action, l.after, l.ip
         FROM audit_log l
         LEFT JOIN staff_users s ON l.actor_kind = 'staff' AND s.id::text = l.actor_id
        WHERE (l.target_kind = 'user' AND l.target_id = $1)
           OR (l.actor_kind = 'user' AND l.actor_id = $1)
        ORDER BY l.seq DESC
        LIMIT $2`,
      [userId, ACTIVITY_LIMIT],
    );
    return res.rows.map((r) => ({
      seq: r.seq,
      at: r.at.toISOString(),
      actorKind: r.actor_kind,
      actorName: r.actor_name,
      action: r.action,
      details: r.after,
      ip: r.ip,
    }));
  }
}
