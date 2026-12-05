import { Inject, Injectable } from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import { normalizeTxRef } from "../ledger/tx-ref";
import { Clock } from "../platform/clock/clock";
import { cursorAtSql, decodeCursor, toPage } from "../platform/db/cursor";
import { Db, type Queryable } from "../platform/db/db";
import { DomainError, ValidationError } from "../platform/errors/domain-error";
import type { Origin } from "../staff/staff-auth.service";
import type { StaffContext } from "../staff/staff.decorators";
import {
  findTransition,
  isClosed,
  transitionsFrom,
  type DisputeCategory,
  type DisputeStatus,
} from "./disputes.rules";
import { maskNameForStaff, maskPhoneForStaff } from "./masking";

interface DisputeRow {
  id: string;
  case_no: string;
  user_id: string;
  phone_e164: string;
  full_name: string | null;
  transaction_ref: string | null;
  category: DisputeCategory;
  subject: string;
  status: DisputeStatus;
  assignee_id: string | null;
  assignee_name: string | null;
  created_at: Date;
  updated_at: Date;
  closed_at: Date | null;
  cursor_at: string;
}

interface EventRow {
  id: string;
  at: Date;
  kind: "opened" | "status" | "assigned" | "note";
  actor_kind: "staff" | "user" | "system";
  actor_name: string | null;
  visibility: "internal" | "customer";
  from_status: DisputeStatus | null;
  to_status: DisputeStatus | null;
  assignee_name: string | null;
  body: string | null;
}

interface NewEvent {
  kind: EventRow["kind"];
  visibility?: EventRow["visibility"];
  from?: DisputeStatus | null;
  to?: DisputeStatus | null;
  assigneeId?: string | null;
  body?: string | null;
}

const SELECT = `SELECT d.id, d.case_no::text AS case_no, d.user_id, u.phone_e164, u.full_name,
       d.transaction_ref, d.category, d.subject, d.status, d.assignee_id, s.full_name AS assignee_name,
       d.created_at, d.updated_at, d.closed_at, ${cursorAtSql("d.created_at")}
  FROM disputes d
  JOIN users u ON u.id = d.user_id
  LEFT JOIN staff_users s ON s.id = d.assignee_id`;

export function toDisputeSummary(r: DisputeRow) {
  return {
    id: r.id,
    caseNo: r.case_no,
    userId: r.user_id,
    userPhoneMasked: maskPhoneForStaff(r.phone_e164),
    userNameMasked: maskNameForStaff(r.full_name),
    transactionRef: r.transaction_ref,
    category: r.category,
    subject: r.subject,
    status: r.status,
    assignee: r.assignee_id ? { id: r.assignee_id, fullName: r.assignee_name ?? "" } : null,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
    closedAt: r.closed_at ? r.closed_at.toISOString() : null,
  };
}

export interface DisputeFilter {
  status?: DisputeStatus | "active" | undefined;
  assignee?: "me" | "none" | undefined;
  userId?: string | undefined;
  transactionRef?: string | undefined;
  cursor?: string | undefined;
  limit: number;
}

/**
 * Customers' cases (DEVELOPMENT_PLAN.md Phase 13, the staff side). Every change locks the case, writes an
 * append-only `dispute_events` row and an audit row in the same transaction. The audit row never carries the
 * subject or the text of a note: those are free text and may name people.
 */
@Injectable()
export class DisputesService {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  /** Newest first. */
  async list(filter: DisputeFilter, staffId: string | null = null) {
    const cursor = filter.cursor ? decodeCursor(filter.cursor) : null;
    const res = await this.db.query<DisputeRow>(
      `${SELECT}
        WHERE ($1::text IS NULL OR CASE WHEN $1 = 'active' THEN d.closed_at IS NULL ELSE d.status = $1 END)
          AND ($2::boolean IS NOT TRUE OR d.assignee_id IS NULL)
          AND ($3::uuid IS NULL OR d.assignee_id = $3)
          AND ($4::uuid IS NULL OR d.user_id = $4)
          AND ($5::text IS NULL OR d.transaction_ref = $5)
          AND ($6::timestamptz IS NULL OR (d.created_at, d.id) < ($6, $7::uuid))
        ORDER BY d.created_at DESC, d.id DESC
        LIMIT $8`,
      [
        filter.status ?? null,
        filter.assignee === "none",
        filter.assignee === "me" ? staffId : null,
        filter.userId ?? null,
        filter.transactionRef ?? null,
        cursor?.at ?? null,
        cursor?.id ?? null,
        filter.limit + 1,
      ],
    );
    const { page, nextCursor } = toPage(res.rows, filter.limit);
    return { items: page.map(toDisputeSummary), nextCursor };
  }

  /** The staff members a case can be given to: active, with `disputes.manage`. */
  async assignees() {
    const res = await this.db.query<{ id: string; full_name: string }>(
      `SELECT u.id, u.full_name FROM staff_users u
        WHERE u.status = 'active'
          AND EXISTS (SELECT 1 FROM staff_role_permissions p
                       WHERE p.role_id = u.role_id AND p.permission = 'disputes.manage')
        ORDER BY u.full_name, u.id`,
    );
    return { assignees: res.rows.map((r) => ({ id: r.id, fullName: r.full_name })) };
  }

  async detail(id: string, db: Queryable = this.db) {
    const found = await db.query<DisputeRow>(`${SELECT} WHERE d.id = $1`, [id]);
    const row = found.rows[0];
    if (!row) throw new DomainError("NOT_FOUND");
    const events = await db.query<EventRow>(
      `SELECT e.id::text AS id, e.at, e.kind, e.actor_kind, a.full_name AS actor_name, e.visibility,
              e.from_status, e.to_status, s.full_name AS assignee_name, e.body
         FROM dispute_events e
         LEFT JOIN staff_users a ON e.actor_kind = 'staff' AND a.id = e.actor_id
         LEFT JOIN staff_users s ON s.id = e.assignee_id
        WHERE e.dispute_id = $1
        ORDER BY e.id`,
      [id],
    );
    return {
      dispute: toDisputeSummary(row),
      events: events.rows.map((e) => ({
        id: e.id,
        at: e.at.toISOString(),
        kind: e.kind,
        actorKind: e.actor_kind,
        actorName: e.actor_name,
        visibility: e.visibility,
        fromStatus: e.from_status,
        toStatus: e.to_status,
        assigneeName: e.assignee_name,
        body: e.body,
      })),
      transitions: transitionsFrom(row.status),
    };
  }

  async open(
    input: {
      userId: string;
      transactionRef?: string | undefined;
      category: DisputeCategory;
      subject: string;
      note?: string | undefined;
    },
    staff: StaffContext,
    origin: Origin,
  ) {
    const id = await this.db.withTransaction(async (tx) => {
      const user = await tx.query("SELECT 1 FROM users WHERE id = $1", [input.userId]);
      if (user.rowCount === 0) throw new DomainError("NOT_FOUND");
      const ref = input.transactionRef
        ? await this.ownTransaction(tx, input.userId, input.transactionRef)
        : null;
      const now = this.clock.now();
      const inserted = await tx.query<{ id: string; case_no: string }>(
        `INSERT INTO disputes (user_id, transaction_ref, category, subject, opened_by_staff_id, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$6) RETURNING id, case_no::text AS case_no`,
        [input.userId, ref, input.category, input.subject, staff.staffId, now],
      );
      const row = inserted.rows[0];
      if (!row) throw new Error("dispute insert returned no row");
      await this.addEvent(tx, row.id, staff, { kind: "opened", to: "open" });
      if (input.note) await this.addEvent(tx, row.id, staff, { kind: "note", body: input.note });
      await this.record(tx, staff, origin, "dispute.opened", row.id, null, {
        caseNo: row.case_no,
        userId: input.userId,
        category: input.category,
        transactionRef: ref,
      });
      return row.id;
    });
    return this.detail(id);
  }

  async changeStatus(
    id: string,
    input: {
      from: DisputeStatus;
      to: DisputeStatus;
      note?: string | undefined;
      visibility: "internal" | "customer";
    },
    staff: StaffContext,
    origin: Origin,
  ) {
    await this.db.withTransaction(async (tx) => {
      const current = await this.lock(tx, id);
      const transition =
        current.status === input.from ? findTransition(current.status, input.to) : undefined;
      if (!transition)
        throw new DomainError("DISPUTE_STATE", undefined, { status: current.status });
      if (transition.noteRequired && !input.note) {
        throw new ValidationError([
          { path: "body.note", code: "required", message: "Closing or reopening needs a note" },
        ]);
      }
      const now = this.clock.now();
      await tx.query(
        "UPDATE disputes SET status = $2, closed_at = $3, updated_at = $4 WHERE id = $1",
        [id, input.to, isClosed(input.to) ? now : null, now],
      );
      await this.addEvent(tx, id, staff, {
        kind: "status",
        from: current.status,
        to: input.to,
        body: input.note ?? null,
        visibility: input.visibility,
      });
      await this.record(
        tx,
        staff,
        origin,
        "dispute.status_changed",
        id,
        { status: current.status },
        { status: input.to },
      );
    });
    return this.detail(id);
  }

  async assign(id: string, assigneeId: string | null, staff: StaffContext, origin: Origin) {
    await this.db.withTransaction(async (tx) => {
      const current = await this.lock(tx, id);
      if (isClosed(current.status)) {
        throw new DomainError("DISPUTE_STATE", undefined, { status: current.status });
      }
      if (current.assignee_id === assigneeId) return;
      if (assigneeId) {
        const eligible = await tx.query(
          `SELECT 1 FROM staff_users u
             JOIN staff_role_permissions p ON p.role_id = u.role_id AND p.permission = 'disputes.manage'
            WHERE u.id = $1 AND u.status = 'active'`,
          [assigneeId],
        );
        if (eligible.rowCount === 0) throw new DomainError("DISPUTE_ASSIGNEE_INVALID");
      }
      await tx.query("UPDATE disputes SET assignee_id = $2, updated_at = $3 WHERE id = $1", [
        id,
        assigneeId,
        this.clock.now(),
      ]);
      await this.addEvent(tx, id, staff, { kind: "assigned", assigneeId });
      await this.record(
        tx,
        staff,
        origin,
        "dispute.assigned",
        id,
        { assigneeId: current.assignee_id },
        { assigneeId },
      );
    });
    return this.detail(id);
  }

  async addNote(
    id: string,
    input: { body: string; visibility: "internal" | "customer" },
    staff: StaffContext,
    origin: Origin,
  ) {
    await this.db.withTransaction(async (tx) => {
      await this.lock(tx, id);
      await this.addEvent(tx, id, staff, {
        kind: "note",
        body: input.body,
        visibility: input.visibility,
      });
      await tx.query("UPDATE disputes SET updated_at = $2 WHERE id = $1", [id, this.clock.now()]);
      await this.record(tx, staff, origin, "dispute.note_added", id, null, {
        visibility: input.visibility,
      });
    });
    return this.detail(id);
  }

  /** The normalised reference, only when the transaction touches one of this customer's accounts. */
  private async ownTransaction(tx: Queryable, userId: string, input: string): Promise<string> {
    const ref = normalizeTxRef(input);
    if (ref) {
      const found = await tx.query(
        `SELECT 1 FROM ledger_transactions t
           JOIN ledger_entries e ON e.transaction_id = t.id
           JOIN accounts a ON a.id = e.account_id
           JOIN owners o ON o.id = a.owner_id
          WHERE t.ref = $1 AND o.kind = 'user' AND o.ref_id = $2
          LIMIT 1`,
        [ref, userId],
      );
      if (found.rowCount) return ref;
    }
    throw new DomainError("DISPUTE_TRANSACTION_UNKNOWN");
  }

  private async lock(tx: Queryable, id: string) {
    const res = await tx.query<{ status: DisputeStatus; assignee_id: string | null }>(
      "SELECT status, assignee_id FROM disputes WHERE id = $1 FOR UPDATE",
      [id],
    );
    const row = res.rows[0];
    if (!row) throw new DomainError("NOT_FOUND");
    return row;
  }

  private async addEvent(tx: Queryable, disputeId: string, staff: StaffContext, event: NewEvent) {
    await tx.query(
      `INSERT INTO dispute_events (dispute_id, at, actor_kind, actor_id, kind, visibility, from_status, to_status, assignee_id, body)
       VALUES ($1,$2,'staff',$3,$4,$5,$6,$7,$8,$9)`,
      [
        disputeId,
        this.clock.now(),
        staff.staffId,
        event.kind,
        event.visibility ?? "internal",
        event.from ?? null,
        event.to ?? null,
        event.assigneeId ?? null,
        event.body ?? null,
      ],
    );
  }

  private async record(
    tx: Queryable,
    staff: StaffContext,
    origin: Origin,
    action: string,
    disputeId: string,
    before: unknown,
    after: unknown,
  ) {
    await this.audit.record(
      {
        actor: { kind: "staff", id: staff.staffId },
        action,
        target: { kind: "dispute", id: disputeId },
        before: before ?? undefined,
        after,
        ...origin,
      },
      tx,
    );
  }
}
