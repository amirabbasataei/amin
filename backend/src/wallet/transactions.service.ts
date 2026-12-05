import { Inject, Injectable } from "@nestjs/common";
import type { AuthContext } from "../identity/current-user";
import { normalizeTxRef } from "../ledger/tx-ref";
import { cursorAtSql, decodeCursor, toPage } from "../platform/db/cursor";
import { Db, type Queryable } from "../platform/db/db";
import { DomainError } from "../platform/errors/domain-error";

export interface TransactionFilter {
  limit: number;
  cursor?: string | undefined;
  assetId?: string | undefined;
  pocketId?: string | undefined;
  type?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

interface TxRow {
  id: string;
  ref: string;
  type: string;
  created_at: Date;
  cursor_at: string;
}

interface EntryRow {
  transaction_id: string;
  pocket_id: string;
  asset_id: string;
  state: string;
  amount: string;
}

/**
 * The customer's transaction history: ledger transactions with at least one entry on one of the owner's
 * accounts, each shown with only the owner's own entries. A transaction another customer is party to is not
 * visible through them, and the platform's side of it (fees, clearing) never appears. The owner id is in every
 * query, so a reference that exists but belongs to someone else is the same 404 as one that does not exist.
 */
@Injectable()
export class TransactionsService {
  constructor(@Inject(Db) private readonly db: Db) {}

  async list(user: Pick<AuthContext, "ownerId">, f: TransactionFilter) {
    const cursor = f.cursor ? decodeCursor(f.cursor) : null;
    const rows = await this.db.query<TxRow>(
      `WITH mine AS (
         SELECT DISTINCT e.transaction_id
           FROM ledger_entries e
           JOIN accounts a ON a.id = e.account_id
          WHERE a.owner_id = $1
            AND ($2::text IS NULL OR a.asset_id = $2)
            AND ($3::uuid IS NULL OR a.pocket_id = $3)
       )
       SELECT t.id, t.ref, t.type, t.created_at, ${cursorAtSql("t.created_at")}
         FROM ledger_transactions t
         JOIN mine m ON m.transaction_id = t.id
        WHERE t.ref IS NOT NULL
          AND ($4::text IS NULL OR t.type = $4)
          AND ($5::timestamptz IS NULL OR t.created_at >= $5)
          AND ($6::timestamptz IS NULL OR t.created_at < $6)
          AND ($7::timestamptz IS NULL OR (t.created_at, t.id) < ($7, $8::uuid))
        ORDER BY t.created_at DESC, t.id DESC
        LIMIT $9`,
      [
        user.ownerId,
        f.assetId ?? null,
        f.pocketId ?? null,
        f.type ?? null,
        f.from ?? null,
        f.to ?? null,
        cursor?.at ?? null,
        cursor?.id ?? null,
        f.limit + 1,
      ],
    );
    const { page, nextCursor } = toPage(rows.rows, f.limit);
    return { items: await this.withEntries(this.db, user.ownerId, page), nextCursor };
  }

  async get(user: AuthContext, refInput: string) {
    const ref = normalizeTxRef(refInput);
    if (!ref) throw new DomainError("NOT_FOUND");
    const res = await this.db.query<TxRow>(
      `SELECT t.id, t.ref, t.type, t.created_at, ${cursorAtSql("t.created_at")}
         FROM ledger_transactions t
        WHERE t.ref = $1
          AND EXISTS (SELECT 1 FROM ledger_entries e JOIN accounts a ON a.id = e.account_id
                       WHERE e.transaction_id = t.id AND a.owner_id = $2)`,
      [ref, user.ownerId],
    );
    const row = res.rows[0];
    if (!row) throw new DomainError("NOT_FOUND");
    const [item] = await this.withEntries(this.db, user.ownerId, [row]);
    if (!item) throw new DomainError("NOT_FOUND");
    return item;
  }

  private async withEntries(db: Queryable, ownerId: string, txs: readonly TxRow[]) {
    if (txs.length === 0) return [];
    const entries = await db.query<EntryRow>(
      `SELECT e.transaction_id, a.pocket_id, a.asset_id, a.state, e.amount::text AS amount
         FROM ledger_entries e
         JOIN accounts a ON a.id = e.account_id
        WHERE e.transaction_id = ANY($1::uuid[]) AND a.owner_id = $2
        ORDER BY e.id`,
      [txs.map((t) => t.id), ownerId],
    );
    return txs.map((t) => ({
      ref: t.ref,
      type: t.type,
      createdAt: t.created_at.toISOString(),
      entries: entries.rows
        .filter((e) => e.transaction_id === t.id)
        .map((e) => ({
          pocketId: e.pocket_id,
          assetId: e.asset_id,
          state: e.state,
          amountMinor: e.amount,
        })),
    }));
  }
}
