import { Inject, Injectable } from "@nestjs/common";
import { redact } from "../audit/audit.service";
import { normalizeTxRef } from "../ledger/tx-ref";
import { Db } from "../platform/db/db";
import { DomainError } from "../platform/errors/domain-error";
import type { StaffContext } from "../staff/staff.decorators";
import { DisputesService } from "./disputes.service";

interface TxRow {
  id: string;
  ref: string;
  type: string;
  meta: unknown;
  idempotency_key: string;
  reverses_id: string | null;
  created_at: Date;
}

interface LinkRow {
  ref: string | null;
  type: string;
  created_at: Date;
}

/** Ledger keys of an operation are `op:<operation id>:<step>` (backend/CLAUDE.md, Domain). */
const OPERATION_KEY = /^op:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):/i;

/** Postings from before references existed (migration 0008) cannot be linked to. */
const toLink = (r: LinkRow) =>
  r.ref ? { ref: r.ref, type: r.type, createdAt: r.created_at.toISOString() } : null;

/**
 * One ledger transaction as staff see it: every posting on both sides, the operation behind it and its other
 * postings. Read-only by construction: nothing here can post, and corrections arrive with maker-checker
 * (Phase 14).
 */
@Injectable()
export class SupportTransactionsService {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(DisputesService) private readonly disputes: DisputesService,
  ) {}

  async get(refInput: string, staff: StaffContext) {
    const ref = normalizeTxRef(refInput);
    if (!ref) throw new DomainError("NOT_FOUND");
    const found = await this.db.query<TxRow>(
      `SELECT id, ref, type, meta, idempotency_key, reverses_id, created_at
         FROM ledger_transactions WHERE ref = $1`,
      [ref],
    );
    const tx = found.rows[0];
    if (!tx) throw new DomainError("NOT_FOUND");

    const entries = await this.db.query<{
      owner_kind: "user" | "org" | "system";
      owner_ref: string | null;
      pocket_id: string;
      pocket_name: string;
      pocket_code: string | null;
      asset_id: string;
      asset_name: string | null;
      unit: string | null;
      decimals: number | null;
      state: "free" | "blocked" | "locked" | "pending" | "pledged" | "claimable";
      amount: string;
    }>(
      `SELECT o.kind AS owner_kind, o.ref_id AS owner_ref, p.id AS pocket_id, p.name AS pocket_name,
              p.code AS pocket_code, a.asset_id, s.name AS asset_name, s.unit, s.decimals, a.state,
              e.amount::text AS amount
         FROM ledger_entries e
         JOIN accounts a ON a.id = e.account_id
         JOIN pockets p ON p.id = a.pocket_id
         JOIN owners o ON o.id = a.owner_id
         LEFT JOIN assets s ON s.id = a.asset_id
        WHERE e.transaction_id = $1
        ORDER BY e.id`,
      [tx.id],
    );

    const reverses = tx.reverses_id
      ? await this.db.query<LinkRow>(
          "SELECT ref, type, created_at FROM ledger_transactions WHERE id = $1",
          [tx.reverses_id],
        )
      : null;
    const reversedBy = await this.db.query<LinkRow>(
      "SELECT ref, type, created_at FROM ledger_transactions WHERE reverses_id = $1",
      [tx.id],
    );

    const operationId = OPERATION_KEY.exec(tx.idempotency_key)?.[1] ?? null;
    const operation = operationId
      ? await this.db.query<{
          id: string;
          type: string;
          status: string;
          amount_rial_minor: string | null;
          request: unknown;
          result: unknown;
          created_at: Date;
          updated_at: Date;
        }>(
          `SELECT id, type, status, amount_rial_minor::text AS amount_rial_minor, request, result, created_at, updated_at
             FROM operations WHERE id = $1`,
          [operationId],
        )
      : null;
    const related = operationId
      ? await this.db.query<LinkRow>(
          `SELECT ref, type, created_at FROM ledger_transactions
            WHERE idempotency_key LIKE $1 AND id <> $2 ORDER BY created_at, id`,
          [`op:${operationId}:%`, tx.id],
        )
      : null;

    const op = operation?.rows[0];
    const first = (rows: LinkRow[] | undefined) => (rows?.[0] ? toLink(rows[0]) : null);
    return {
      ref: tx.ref,
      type: tx.type,
      createdAt: tx.created_at.toISOString(),
      meta: redact(tx.meta),
      reverses: first(reverses?.rows),
      reversedBy: first(reversedBy.rows),
      entries: entries.rows.map((e) => ({
        ownerKind: e.owner_kind,
        userId: e.owner_kind === "user" ? e.owner_ref : null,
        pocketId: e.pocket_id,
        pocketName: e.pocket_name,
        pocketCode: e.pocket_code,
        assetId: e.asset_id,
        assetName: e.asset_name,
        unit: e.unit,
        decimals: e.decimals ?? 0,
        state: e.state,
        amountMinor: e.amount,
      })),
      operation: op
        ? {
            id: op.id,
            type: op.type,
            status: op.status,
            amountRialMinor: op.amount_rial_minor,
            createdAt: op.created_at.toISOString(),
            updatedAt: op.updated_at.toISOString(),
            request: redact(op.request),
            result: redact(op.result),
          }
        : null,
      related: (related?.rows ?? []).map(toLink).filter((l) => l !== null),
      disputes: staff.permissions.has("disputes.read")
        ? (await this.disputes.list({ transactionRef: tx.ref, limit: 20 })).items.map((d) => ({
            id: d.id,
            caseNo: d.caseNo,
            subject: d.subject,
            status: d.status,
          }))
        : null,
    };
  }
}
