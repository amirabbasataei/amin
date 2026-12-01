import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { PG_POOL } from "../database/database.module";
import { withTransaction, type Queryable, type TxPool } from "../platform/db/db";
import {
  AlreadyReversedError,
  assertBalanced,
  assertWellFormed,
  IdempotencyConflictError,
  InsufficientFundsError,
  NotReversibleError,
  TransactionNotFoundError,
  UnknownAccountError,
  requestHash,
  type PostInput,
} from "./ledger.rules";
import { generateTxRef } from "./tx-ref";

export interface PostResult {
  transactionId: string;
  /** True when this idempotency key was already applied; nothing was changed. */
  replayed: boolean;
}

export type BalanceState = "free" | "blocked" | "locked" | "pending" | "pledged" | "claimable";

export interface AccountRef {
  pocketId: string;
  assetId: string;
  state: BalanceState;
  /** Set for locked positions that unlock on their own date (an Amian or fund lot). */
  lotId?: string | null;
}

export interface StatementLine {
  entryId: string;
  transactionId: string;
  type: string;
  /** Signed minor units as a decimal string: positive credited the account. */
  amount: string;
  /** The account's balance right after this entry, as a decimal string. */
  balanceAfter: string;
  createdAt: string;
  meta: Record<string, unknown>;
}

export interface Statement {
  accountId: string;
  items: StatementLine[];
  /** Pass it back as `cursor` for the next (older) page; null on the last page. */
  nextCursor: string | null;
}

export const STATEMENT_DEFAULT_LIMIT = 50;
export const STATEMENT_MAX_LIMIT = 200;

/**
 * The only code allowed to change balances. Callers (withdrawals, conversions, ...)
 * decide *what* should move; this decides whether it can, and applies it atomically.
 *
 * `postWithin` joins the caller's transaction so a business operation can write its own row, the
 * ledger posting and an outbox event atomically; `post` is the same thing in a transaction of its own.
 */
@Injectable()
export class LedgerService {
  constructor(@Inject(PG_POOL) private readonly pool: TxPool) {}

  /** Posts in its own transaction. Use `postWithin` when other writes must commit with it. */
  post(input: PostInput): Promise<PostResult> {
    assertWellFormed(input.entries);
    return withTransaction(this.pool, (tx) => this.postWithin(tx, input));
  }

  /**
   * Posts inside the caller's open transaction: it commits or rolls back with the caller. A domain
   * failure (insufficient funds, key reuse, unknown account) is raised after rolling back only this
   * posting, so the caller's transaction stays usable and it may handle the error or abort.
   */
  async postWithin(tx: Queryable, input: PostInput): Promise<PostResult> {
    assertWellFormed(input.entries);
    const hash = requestHash(input);
    for (let attempt = 1; ; attempt++) {
      const savepoint = `ledger_${randomUUID().replaceAll("-", "")}`;
      await tx.query(`SAVEPOINT ${savepoint}`);
      try {
        const result = await this.apply(tx, input, hash);
        await tx.query(`RELEASE SAVEPOINT ${savepoint}`);
        return result;
      } catch (err) {
        await tx.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
        await tx.query(`RELEASE SAVEPOINT ${savepoint}`);
        if (isPgError(err, "23514", "accounts_non_negative")) {
          throw new InsufficientFundsError("Insufficient funds");
        }
        if (isPgError(err, "23505", "ledger_transactions_reverses_id_key")) {
          throw new AlreadyReversedError("Transaction was already reversed");
        }
        // A reference collision (about 2^-50 per pair) is not the caller's problem: draw another.
        if (isPgError(err, "23505", "ledger_transactions_ref_key") && attempt < 3) continue;
        throw err;
      }
    }
  }

  private async apply(tx: Queryable, input: PostInput, hash: string): Promise<PostResult> {
    // Concurrent requests with the same key block here until the first one commits or rolls back.
    const inserted = await tx.query<{ id: string }>(
      `INSERT INTO ledger_transactions (idempotency_key, request_hash, type, meta, reverses_id, ref)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (idempotency_key) DO NOTHING
       RETURNING id`,
      [
        input.idempotencyKey,
        hash,
        input.type,
        JSON.stringify(input.meta ?? {}),
        input.reversesId ?? null,
        generateTxRef(),
      ],
    );

    if (inserted.rowCount === 0) {
      const existing = await tx.query<{ id: string; request_hash: string }>(
        "SELECT id, request_hash FROM ledger_transactions WHERE idempotency_key = $1",
        [input.idempotencyKey],
      );
      const row = existing.rows[0];
      if (!row) throw new Error("Idempotency row vanished");
      if (row.request_hash !== hash) {
        throw new IdempotencyConflictError(
          "Idempotency key was already used with a different request",
        );
      }
      return { transactionId: row.id, replayed: true };
    }
    const transactionId = inserted.rows[0]?.id;
    if (!transactionId) throw new Error("Ledger insert returned no id");

    // Lock in a fixed order so two transactions touching the same accounts cannot deadlock.
    const ids = input.entries.map((e) => e.accountId);
    const locked = await tx.query<{ id: string; asset_id: string }>(
      "SELECT id, asset_id FROM accounts WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE",
      [ids],
    );
    if (locked.rowCount !== ids.length)
      throw new UnknownAccountError("One or more accounts do not exist");
    assertBalanced(input.entries, new Map(locked.rows.map((r) => [r.id, r.asset_id])));

    for (const e of input.entries) {
      await tx.query(
        "INSERT INTO ledger_entries (transaction_id, account_id, amount) VALUES ($1, $2, $3)",
        [transactionId, e.accountId, e.amount.toString(10)],
      );
      await tx.query("UPDATE accounts SET balance = balance + $2 WHERE id = $1", [
        e.accountId,
        e.amount.toString(10),
      ]);
    }
    return { transactionId, replayed: false };
  }

  /** Reverses a transaction in its own database transaction. See `reverseWithin`. */
  reverse(transactionId: string, idempotencyKey: string): Promise<PostResult> {
    return withTransaction(this.pool, (tx) =>
      this.reverseWithin(tx, transactionId, idempotencyKey),
    );
  }

  /**
   * Corrects a posting the only way the append-only ledger allows: a new transaction with every
   * entry negated, linked to the original. A transaction can be reversed once (the database enforces
   * it) and a reversal cannot be reversed. It fails with `INSUFFICIENT_FUNDS` if an account has
   * since spent the money, and the caller then decides what to do (usually an operator follow-up).
   * The same `idempotencyKey` replays the first result.
   */
  async reverseWithin(
    tx: Queryable,
    transactionId: string,
    idempotencyKey: string,
  ): Promise<PostResult> {
    const original = await tx.query<{ type: string; reverses_id: string | null }>(
      "SELECT type, reverses_id FROM ledger_transactions WHERE id = $1",
      [transactionId],
    );
    const row = original.rows[0];
    if (!row) throw new TransactionNotFoundError("Transaction to reverse does not exist");
    if (row.reverses_id !== null) throw new NotReversibleError("A reversal cannot be reversed");

    const entries = await tx.query<{ account_id: string; amount: string }>(
      "SELECT account_id, amount FROM ledger_entries WHERE transaction_id = $1 ORDER BY id",
      [transactionId],
    );
    return this.postWithin(tx, {
      idempotencyKey,
      type: "reversal",
      reversesId: transactionId,
      meta: { reverses: transactionId, originalType: row.type },
      entries: entries.rows.map((e) => ({ accountId: e.account_id, amount: -BigInt(e.amount) })),
    });
  }

  /**
   * One page of an account's entries, newest first, with the running balance after each entry.
   * `cursor` is the `nextCursor` of the previous page. Reads one statement, so a page is consistent
   * even while postings land.
   */
  async statement(
    accountId: string,
    cursor?: string | null,
    limit: number = STATEMENT_DEFAULT_LIMIT,
    db: Queryable = this.pool,
  ): Promise<Statement> {
    if (cursor != null && !/^\d{1,18}$/.test(cursor)) {
      throw new UnknownAccountError("Invalid statement cursor");
    }
    const size = Math.min(Math.max(Math.trunc(limit), 1), STATEMENT_MAX_LIMIT);
    const res = await db.query<{
      id: string;
      transaction_id: string;
      type: string;
      amount: string;
      balance_after: string;
      created_at: Date;
      meta: Record<string, unknown>;
    }>(
      `SELECT e.id, e.transaction_id, t.type, e.amount, t.created_at, t.meta,
              a.balance - COALESCE((SELECT SUM(n.amount) FROM ledger_entries n
                                     WHERE n.account_id = e.account_id AND n.id > e.id), 0) AS balance_after
       FROM ledger_entries e
       JOIN ledger_transactions t ON t.id = e.transaction_id
       JOIN accounts a ON a.id = e.account_id
       WHERE e.account_id = $1 AND ($2::bigint IS NULL OR e.id < $2::bigint)
       ORDER BY e.id DESC
       LIMIT $3`,
      [accountId, cursor ?? null, size + 1],
    );
    const page = res.rows.slice(0, size);
    const last = page[page.length - 1];
    return {
      accountId,
      items: page.map((r) => ({
        entryId: r.id,
        transactionId: r.transaction_id,
        type: r.type,
        amount: r.amount,
        balanceAfter: r.balance_after,
        createdAt: r.created_at.toISOString(),
        meta: r.meta,
      })),
      nextCursor: res.rows.length > size && last ? last.id : null,
    };
  }

  /**
   * Finds the account for `(pocket, asset, state, lot)` or creates it. The owner and the customer/system
   * kind come from the pocket, never from the caller. `allowNegative` only applies when the account is
   * created: platform accounts that front for an outside party (PSP clearing, treasury) may go negative.
   */
  async getOrCreateAccount(
    ref: AccountRef,
    opts: { allowNegative?: boolean } = {},
    db: Queryable = this.pool,
  ): Promise<string> {
    const lotId = ref.lotId ?? null;
    try {
      await db.query(
        `INSERT INTO accounts (owner_id, pocket_id, asset_id, state, lot_id, kind, allow_negative)
         SELECT p.owner_id, p.id, $2::text, $3::text, $4::uuid,
                CASE WHEN o.kind = 'system' THEN 'system' ELSE 'customer' END, $5::boolean
         FROM pockets p JOIN owners o ON o.id = p.owner_id
         WHERE p.id = $1
         ON CONFLICT ON CONSTRAINT accounts_identity_key DO NOTHING`,
        [ref.pocketId, ref.assetId, ref.state, lotId, opts.allowNegative ?? false],
      );
    } catch (err) {
      if ((err as { code?: string } | null)?.code === "23503") {
        throw new UnknownAccountError("Unknown asset or lot");
      }
      throw err;
    }
    const found = await db.query<{ id: string }>(
      `SELECT id FROM accounts
       WHERE pocket_id = $1 AND asset_id = $2 AND state = $3 AND lot_id IS NOT DISTINCT FROM $4::uuid`,
      [ref.pocketId, ref.assetId, ref.state, lotId],
    );
    const id = found.rows[0]?.id;
    if (!id) throw new UnknownAccountError("Pocket does not exist");
    return id;
  }

  /** Finds or creates the lot for a position that unlocks at `unlockAt` (one per date and source operation). */
  async getOrCreateLot(
    unlockAt: Date,
    sourceOperationId: string | null = null,
    db: Queryable = this.pool,
  ): Promise<string> {
    await db.query(
      `INSERT INTO lots (unlock_at, source_operation_id) VALUES ($1::timestamptz, $2::uuid)
       ON CONFLICT DO NOTHING`,
      [unlockAt, sourceOperationId],
    );
    const found = await db.query<{ id: string }>(
      `SELECT id FROM lots WHERE unlock_at = $1::timestamptz AND source_operation_id IS NOT DISTINCT FROM $2::uuid`,
      [unlockAt, sourceOperationId],
    );
    const id = found.rows[0]?.id;
    if (!id) throw new Error("Lot vanished");
    return id;
  }
}

function isPgError(err: unknown, code: string, constraint: string): boolean {
  const e = err as { code?: string; constraint?: string } | null;
  return e?.code === code && e.constraint === constraint;
}
