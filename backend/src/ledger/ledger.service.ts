import { Inject, Injectable } from "@nestjs/common";
import { Pool } from "pg";
import { PG_POOL } from "../database/database.module";
import {
  assertBalanced,
  assertWellFormed,
  IdempotencyConflictError,
  InsufficientFundsError,
  UnknownAccountError,
  requestHash,
  type PostInput,
} from "./ledger.rules";

export interface PostResult {
  transactionId: string;
  /** True when this idempotency key was already applied; nothing was changed. */
  replayed: boolean;
}

/**
 * The only code allowed to change balances. Callers (withdrawals, conversions, ...)
 * decide *what* should move; this decides whether it can, and applies it atomically.
 */
@Injectable()
export class LedgerService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async post(input: PostInput): Promise<PostResult> {
    assertWellFormed(input.entries);
    const hash = requestHash(input);

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      // Concurrent requests with the same key block here until the first one commits or rolls back.
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO ledger_transactions (idempotency_key, request_hash, type, meta)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (idempotency_key) DO NOTHING
         RETURNING id`,
        [input.idempotencyKey, hash, input.type, JSON.stringify(input.meta ?? {})],
      );

      if (inserted.rowCount === 0) {
        const existing = await client.query<{ id: string; request_hash: string }>(
          "SELECT id, request_hash FROM ledger_transactions WHERE idempotency_key = $1",
          [input.idempotencyKey],
        );
        await client.query("ROLLBACK");
        const row = existing.rows[0];
        if (!row) throw new Error("Idempotency row vanished");
        if (row.request_hash !== hash) {
          throw new IdempotencyConflictError(
            "Idempotency key was already used with a different request",
          );
        }
        return { transactionId: row.id, replayed: true };
      }
      const transactionId = inserted.rows[0]!.id;

      // Lock in a fixed order so two transactions touching the same accounts cannot deadlock.
      const ids = input.entries.map((e) => e.accountId);
      const locked = await client.query<{ id: string; asset_id: string }>(
        "SELECT id, asset_id FROM accounts WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE",
        [ids],
      );
      if (locked.rowCount !== ids.length)
        throw new UnknownAccountError("One or more accounts do not exist");
      assertBalanced(input.entries, new Map(locked.rows.map((r) => [r.id, r.asset_id])));

      for (const e of input.entries) {
        await client.query(
          "INSERT INTO ledger_entries (transaction_id, account_id, amount) VALUES ($1, $2, $3)",
          [transactionId, e.accountId, e.amount.toString(10)],
        );
        await client.query("UPDATE accounts SET balance = balance + $2 WHERE id = $1", [
          e.accountId,
          e.amount.toString(10),
        ]);
      }

      await client.query("COMMIT");
      return { transactionId, replayed: false };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      if (isPgError(err, "23514", "accounts_non_negative")) {
        throw new InsufficientFundsError("Insufficient funds");
      }
      throw err;
    } finally {
      client.release();
    }
  }
}

function isPgError(err: unknown, code: string, constraint: string): boolean {
  const e = err as { code?: string; constraint?: string } | null;
  return e?.code === code && e.constraint === constraint;
}
