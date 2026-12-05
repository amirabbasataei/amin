import { Inject, Injectable, Logger } from "@nestjs/common";
import { AuditService } from "../../audit/audit.service";
import { pspCallbackBase } from "../../config/env";
import type { AuthContext } from "../../identity/current-user";
import {
  AUTHORITY_PATTERN,
  PAYMENT_GATEWAY,
  PaymentGatewayError,
  type GatewayId,
  type InquiryStatus,
  type PaymentGateway,
  type StartedPayment,
  type VerifiedPayment,
} from "../../integrations/psp/port";
import { LedgerService } from "../../ledger/ledger.service";
import { parseMinor } from "../../ledger/money";
import { Clock } from "../../platform/clock/clock";
import { Db, type Queryable } from "../../platform/db/db";
import { DomainError } from "../../platform/errors/domain-error";
import { PLATFORM_CONFIG, type PlatformConfig } from "../../platform/platform.config";
import { PolicyService } from "../../policy/policy.service";
import { TOPUP } from "./topup.config";
import { TopupHooks } from "./topup.hooks";
import { isOpen, isSettled, nextCheckAt, watchIsOver, type TopupStatus } from "./topup.rules";

export const CALLBACK_PATH = "/psp/callback";
export const RETURN_PATH = "/topup/return";

/**
 * Why we are asking about a payment. `callback_ok` / `callback_nok`: the payer's browser came back, claiming
 * one or the other (never believed, only used to choose what to ask). `gateway_paid`: the gateway itself says
 * money moved. `poll`: the worker's turn.
 */
export type Evidence = "callback_ok" | "callback_nok" | "gateway_paid" | "poll";

type Closed = "cancelled" | "failed" | "expired";

interface Origin {
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
}

interface Row {
  operation_id: string;
  owner_id: string;
  user_id: string;
  pocket_id: string;
  amount_minor: string;
  psp: GatewayId;
  psp_sandbox: boolean;
  authority: string | null;
  ref_id: string | null;
  card_pan_masked: string | null;
  expires_at: Date;
  created_at: Date;
  updated_at: Date;
  status: TopupStatus;
  ledger_ref: string | null;
}

const SELECT = `
  SELECT t.operation_id, t.owner_id, t.user_id, t.pocket_id, t.amount_minor::text AS amount_minor, t.psp,
         t.psp_sandbox, t.authority, t.ref_id, t.card_pan_masked, t.expires_at, t.created_at, t.updated_at,
         o.status, l.ref AS ledger_ref
    FROM topups t
    JOIN operations o ON o.id = t.operation_id
    LEFT JOIN ledger_transactions l ON l.id = t.ledger_transaction_id`;

const SETTLED = ["succeeded", "needs_review"];
const SYSTEM = { kind: "system" } as const;

const pspCode = (err: unknown) => (err instanceof PaymentGatewayError ? err.code : null);

/** Only a gateway's failure to answer is handled; anything else is a bug and must surface. */
function noAnswer(err: unknown): string | null {
  if (!(err instanceof PaymentGatewayError)) throw err;
  return err.code;
}

/**
 * Top-up through the payment gateway. The rules it keeps:
 *  - a credit happens only after the gateway verified **our stored amount**, and exactly once (the operation
 *    row is locked, and the ledger key is `op:<id>:settle`);
 *  - nothing a browser says is believed: the callback only says which payment to ask about;
 *  - the gateway is never called inside a database transaction;
 *  - what cannot be settled safely becomes `needs_review` with an audit row, and automation stops there.
 */
@Injectable()
export class TopupService {
  private readonly log = new Logger(TopupService.name);

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(LedgerService) private readonly ledger: LedgerService,
    @Inject(PolicyService) private readonly policy: PolicyService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    @Inject(TopupHooks) private readonly hooks: TopupHooks,
    @Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig,
  ) {}

  /** Records the top-up (limits checked under the owner's lock), then asks the gateway for a payment page. */
  async start(
    user: AuthContext,
    input: { pocketId: string; amountMinor: string },
    idempotencyKey: string,
    origin: Origin,
  ) {
    const amount = parseMinor(input.amountMinor);
    if (amount < TOPUP.minMinor || amount > TOPUP.maxMinor) {
      throw new DomainError("AMOUNT_OUT_OF_RANGE", undefined, {
        minMinor: TOPUP.minMinor.toString(10),
        maxMinor: TOPUP.maxMinor.toString(10),
      });
    }
    const recorded = await this.db.withTransaction((tx) =>
      this.record(tx, user, input.pocketId, amount, idempotencyKey, origin),
    );
    if (recorded.known) {
      const topup = this.view(recorded.known);
      return { topup, redirectUrl: topup.redirectUrl ?? this.returnUrl(topup.id) };
    }
    const { id } = recorded;
    let payment: StartedPayment;
    try {
      payment = await this.gateway.request({
        amountRialMinor: amount,
        description: TOPUP.description,
        callbackUrl: `${pspCallbackBase(this.config.env)}${CALLBACK_PATH}`,
      });
    } catch (err) {
      await this.requestFailed(id, err);
      if (err instanceof PaymentGatewayError) throw new DomainError("PSP_UNAVAILABLE");
      throw err;
    }
    await this.attach(id, payment.authority);
    return { topup: this.view(await this.require(id)), redirectUrl: payment.redirectUrl };
  }

  /** The customer's own top-up; anyone else's is a 404. Reading never calls the gateway. */
  async get(user: AuthContext, id: string) {
    const res = await this.db.query<Row>(
      `${SELECT} WHERE t.operation_id = $1 AND t.owner_id = $2`,
      [id, user.ownerId],
    );
    const row = res.rows[0];
    if (!row) throw new DomainError("NOT_FOUND");
    return this.view(row);
  }

  /**
   * The payer's browser is back from the gateway, without a session (a cross-site redirect carries no
   * SameSite=Strict cookie). Resolves the payment named by `authority` and answers where to send the browser.
   */
  async handleCallback(authority: string | undefined, status: string | undefined): Promise<string> {
    if (!authority || !AUTHORITY_PATTERN.test(authority)) return this.returnUrl(null);
    const res = await this.db.query<{ operation_id: string }>(
      "SELECT operation_id FROM topups WHERE psp = $1 AND psp_sandbox = $2 AND authority = $3",
      [this.gateway.id, this.gateway.sandbox, authority],
    );
    const id = res.rows[0]?.operation_id;
    if (!id) return this.returnUrl(null);
    // Whatever goes wrong here, the browser still gets back to the app, which shows the real status.
    await this.safely(id, status === "OK" ? "callback_ok" : "callback_nok");
    return this.returnUrl(id);
  }

  /** The worker's turn: asks about every payment whose next check is due. Returns how many were taken. */
  async pollDue(): Promise<number> {
    const now = this.clock.now();
    const claimed = await this.db.query<{ operation_id: string }>(
      `UPDATE topups SET next_check_at = $2, check_count = check_count + 1
        WHERE operation_id IN (
          SELECT operation_id FROM topups
           WHERE next_check_at <= $1 AND psp = $3 AND psp_sandbox = $4
           ORDER BY next_check_at LIMIT $5 FOR UPDATE SKIP LOCKED)
        RETURNING operation_id`,
      [
        now,
        new Date(now.getTime() + TOPUP.claimMs),
        this.gateway.id,
        this.gateway.sandbox,
        TOPUP.batch,
      ],
    );
    for (const r of claimed.rows) await this.safely(r.operation_id, "poll");
    return claimed.rows.length;
  }

  /**
   * Payments the gateway holds as paid but not verified: the backstop for a browser that never came back and
   * for one paid after we had closed it. Asked only while some recent top-up is still unsettled.
   */
  async sweepUnverified(): Promise<number> {
    const since = new Date(this.clock.now().getTime() - TOPUP.watchMs);
    const waiting = await this.db.query(
      `SELECT 1 FROM topups t JOIN operations o ON o.id = t.operation_id
        WHERE t.created_at > $1 AND t.psp = $2 AND t.psp_sandbox = $3 AND t.authority IS NOT NULL
          AND o.status <> ALL($4::text[]) LIMIT 1`,
      [since, this.gateway.id, this.gateway.sandbox, SETTLED],
    );
    if (waiting.rows.length === 0) return 0;
    const authorities = await this.gateway.listUnverified();
    if (authorities.length === 0) return 0;
    const ours = await this.db.query<{ operation_id: string }>(
      `SELECT t.operation_id FROM topups t JOIN operations o ON o.id = t.operation_id
        WHERE t.psp = $1 AND t.psp_sandbox = $2 AND t.authority = ANY($3::text[])
          AND o.status <> ALL($4::text[])`,
      [this.gateway.id, this.gateway.sandbox, authorities, SETTLED],
    );
    for (const r of ours.rows) await this.safely(r.operation_id, "gateway_paid");
    return ours.rows.length;
  }

  /** Asks the gateway about one top-up and applies the answer. Safe to run any number of times. */
  async resolve(id: string, evidence: Evidence): Promise<void> {
    const t = await this.load(id);
    if (!t || !this.isMine(t)) return;
    if (isSettled(t.status)) return this.stopWatching(id);
    const authority = t.authority;
    if (!authority) {
      const idle = this.clock.now().getTime() - t.updated_at.getTime();
      if (t.status === "created" && idle >= TOPUP.requestStaleMs) {
        await this.close(t, "failed", "request_lost");
      }
      return;
    }
    if (evidence === "callback_ok" || evidence === "gateway_paid") {
      return this.verify(t, authority, evidence);
    }
    const overdue = this.clock.now().getTime() >= t.expires_at.getTime();
    let status: InquiryStatus;
    try {
      status = await this.gateway.inquiry(authority);
    } catch (err) {
      const code = noAnswer(err);
      // No status. A payment the payer says they left, or an overdue one, is settled by verify itself.
      if (evidence === "callback_nok" || overdue) return this.verify(t, authority, evidence);
      return this.recheck(t, { urgent: false, claimsPaid: false, code });
    }
    if (status === "PAID" || status === "VERIFIED")
      return this.verify(t, authority, "gateway_paid");
    if (status === "FAILED") {
      return this.close(t, evidence === "callback_nok" ? "cancelled" : "failed", "gateway_failed");
    }
    if (status === "REVERSED") return this.close(t, "failed", "gateway_reversed");
    // IN_BANK. If the payer says they left, verify gives the definite answer.
    if (evidence === "callback_nok") return this.verify(t, authority, evidence);
    if (overdue) return this.close(t, "expired", "not_paid_in_time", { keepWatching: true });
    return this.recheck(t, { urgent: false, claimsPaid: false, code: status });
  }

  private async verify(t: Row, authority: string, evidence: Evidence): Promise<void> {
    // Arm a re-check first: if the process dies, or the credit fails, after the gateway has said yes, the
    // worker comes back (and the gateway then answers "already verified").
    await this.arm(t.operation_id);
    const claimsPaid = evidence === "callback_ok" || evidence === "gateway_paid";
    let outcome;
    try {
      outcome = await this.gateway.verify(authority, BigInt(t.amount_minor));
    } catch (err) {
      return this.recheck(t, { urgent: evidence !== "poll", claimsPaid, code: noAnswer(err) });
    }
    switch (outcome.kind) {
      case "paid":
        return this.credit(t.operation_id, outcome);
      case "amount_mismatch":
        return this.review(t, "amount_mismatch", outcome.code);
      case "unknown_payment":
        // Already closed as unpaid and nobody says otherwise: it stays closed.
        if (!isOpen(t.status) && !claimsPaid) return this.stopWatching(t.operation_id);
        return this.review(t, "unknown_payment", outcome.code);
      case "not_paid":
        if (evidence === "callback_nok") {
          return this.close(t, "cancelled", "not_paid", { code: outcome.code });
        }
        if (evidence === "callback_ok") {
          return this.close(t, "failed", "not_paid", { code: outcome.code });
        }
        if (evidence === "poll") {
          return this.close(t, "expired", "not_paid_in_time", {
            code: outcome.code,
            keepWatching: true,
          });
        }
        // The gateway lists it as paid and will not verify it: ask again.
        return this.recheck(t, { urgent: true, claimsPaid, code: outcome.code });
    }
  }

  /** The only place a top-up moves money: `psp_clearing -> the pocket's free rial`, once. */
  private async credit(id: string, paid: VerifiedPayment): Promise<void> {
    await this.db.withTransaction(async (tx) => {
      const row = await this.lock(tx, id);
      if (!row || row.status === "succeeded") return;
      const now = this.clock.now();
      const amount = BigInt(row.amount_minor);
      const pocket = await this.ledger.getOrCreateAccount(
        { pocketId: row.pocket_id, assetId: "rial", state: "free" },
        {},
        tx,
      );
      const posted = await this.ledger.postWithin(tx, {
        idempotencyKey: `op:${id}:settle`,
        type: "topup",
        meta: { operationId: id, psp: row.psp },
        entries: [
          { accountId: await this.clearingAccount(tx), amount: -amount },
          { accountId: pocket, amount },
        ],
      });
      const fee = paid.feeMinor?.toString(10) ?? null;
      await tx.query(
        `UPDATE topups SET ledger_transaction_id = $2, verified_at = $3, updated_at = $3, next_check_at = NULL,
                ref_id = $4, card_pan_masked = $5, card_hash = $6, fee_minor = $7, fee_type = $8,
                review_reason = NULL
          WHERE operation_id = $1`,
        [
          id,
          posted.transactionId,
          now,
          paid.refId,
          paid.cardPanMasked,
          paid.cardHash,
          fee,
          paid.feeType,
        ],
      );
      await this.setStatus(tx, row, "succeeded", {
        refId: paid.refId,
        cardPanMasked: paid.cardPanMasked,
        feeMinor: fee,
        feeType: paid.feeType,
      });
      await this.hooks.afterCredit(tx, {
        operationId: id,
        userId: row.user_id,
        ownerId: row.owner_id,
        pocketId: row.pocket_id,
        amountMinor: amount,
      });
      await this.audit.record(
        {
          actor: SYSTEM,
          action: "topup.succeeded",
          target: { kind: "user", id: row.user_id },
          before: { status: row.status },
          after: {
            operationId: id,
            amountMinor: row.amount_minor,
            psp: row.psp,
            refId: paid.refId,
            alreadyVerified: paid.alreadyVerified,
          },
        },
        tx,
      );
    });
  }

  private async record(
    tx: Queryable,
    user: AuthContext,
    pocketId: string,
    amount: bigint,
    key: string,
    origin: Origin,
  ): Promise<{ known: Row; id?: undefined } | { known?: undefined; id: string }> {
    await this.policy.lockOwnerLimits(tx, user.ownerId);
    const now = this.clock.now();
    const same = await tx.query<{ id: string; type: string }>(
      "SELECT id, type FROM operations WHERE owner_id = $1 AND idempotency_key = $2 FOR UPDATE",
      [user.ownerId, key],
    );
    const prior = same.rows[0];
    if (prior) {
      // The HTTP replay normally answers first; this is a key reused after a failure, or after its 24 h.
      const row = prior.type === "topup" ? await this.load(prior.id, tx) : undefined;
      if (
        !row ||
        !this.isMine(row) ||
        row.pocket_id !== pocketId ||
        row.amount_minor !== amount.toString(10)
      ) {
        throw new DomainError("IDEMPOTENCY_KEY_REUSED");
      }
      if (row.authority) return { known: row };
      if (
        row.status === "created" &&
        now.getTime() - row.updated_at.getTime() < TOPUP.requestStaleMs
      ) {
        throw new DomainError("IDEMPOTENCY_IN_PROGRESS", undefined, { retryAfterSeconds: 1 });
      }
      // The gateway never gave a payment for it: try again under the same operation. It is taken out of
      // today's usage while the limits are checked afresh.
      await tx.query("UPDATE operations SET status = 'failed' WHERE id = $1", [prior.id]);
    }

    const pocket = await tx.query("SELECT 1 FROM pockets WHERE id = $1 AND owner_id = $2", [
      pocketId,
      user.ownerId,
    ]);
    if (pocket.rows.length === 0) throw new DomainError("NOT_FOUND");
    const ctx = await this.policy.loadContext(user.userId, user.ownerId, tx);
    // No pocket in the intent: a pocket lock keeps money from leaving, it does not stop deposits.
    this.policy.require(ctx, { op: "topup", assetId: "rial", amountMinor: amount });

    const stale = new Date(now.getTime() + TOPUP.requestStaleMs);
    const expires = new Date(now.getTime() + TOPUP.expiryMs);
    let id = prior?.id;
    if (id) {
      await tx.query(
        "UPDATE operations SET status = 'created', result = NULL, created_at = $2, updated_at = $2 WHERE id = $1",
        [id, now],
      );
      await tx.query(
        `UPDATE topups SET last_psp_code = NULL, next_check_at = $3, expires_at = $4, created_at = $2,
                updated_at = $2 WHERE operation_id = $1`,
        [id, now, stale, expires],
      );
    } else {
      const op = await tx.query<{ id: string }>(
        `INSERT INTO operations (owner_id, type, status, idempotency_key, request, amount_rial_minor,
                                 created_at, updated_at)
         VALUES ($1, 'topup', 'created', $2, $3, $4, $5, $5) RETURNING id`,
        [
          user.ownerId,
          key,
          JSON.stringify({ pocketId, amountMinor: amount.toString(10), psp: this.gateway.id }),
          amount.toString(10),
          now,
        ],
      );
      id = op.rows[0]?.id;
      if (!id) throw new Error("Operation insert returned no id");
      await tx.query(
        `INSERT INTO topups (operation_id, owner_id, user_id, pocket_id, amount_minor, psp, psp_sandbox,
                             next_check_at, expires_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)`,
        [
          id,
          user.ownerId,
          user.userId,
          pocketId,
          amount.toString(10),
          this.gateway.id,
          this.gateway.sandbox,
          stale,
          expires,
          now,
        ],
      );
    }
    await this.audit.record(
      {
        actor: { kind: "user", id: user.userId },
        action: "operation.topup.create",
        target: { kind: "operation", id },
        after: {
          amountMinor: amount.toString(10),
          pocketId,
          psp: this.gateway.id,
          sandbox: this.gateway.sandbox,
          retry: prior !== undefined,
        },
        ...origin,
      },
      tx,
    );
    return { id };
  }

  /** Stores the gateway's id of the payment, before the browser is told where to go. */
  private async attach(id: string, authority: string): Promise<void> {
    await this.db.withTransaction(async (tx) => {
      const now = this.clock.now();
      const op = await tx.query(
        "UPDATE operations SET status = 'pending', updated_at = $2 WHERE id = $1 AND status = 'created'",
        [id, now],
      );
      if (op.rowCount !== 1) throw new DomainError("PSP_UNAVAILABLE");
      await tx.query(
        "UPDATE topups SET authority = $2, next_check_at = $3, updated_at = $4 WHERE operation_id = $1",
        [id, authority, new Date(now.getTime() + TOPUP.firstCheckMs), now],
      );
    });
  }

  private async requestFailed(id: string, err: unknown): Promise<void> {
    this.log.warn(
      `top-up ${id}: the gateway gave no payment: ${err instanceof Error ? err.message : String(err)}`,
    );
    await this.db.withTransaction(async (tx) => {
      const row = await this.lock(tx, id);
      if (row?.status !== "created") return;
      await this.finish(tx, row, "failed", "gateway_request", pspCode(err), "topup.request_failed");
    });
  }

  /** Ends an unpaid top-up. One that is already closed only has its watch updated. */
  private async close(
    t: Row,
    to: Closed,
    reason: string,
    options: { code?: string | null; keepWatching?: boolean } = {},
  ): Promise<void> {
    await this.db.withTransaction(async (tx) => {
      const row = await this.lock(tx, t.operation_id);
      if (!row || isSettled(row.status)) return;
      const now = this.clock.now();
      const next =
        options.keepWatching && !watchIsOver(now, row.created_at)
          ? nextCheckAt({
              now,
              createdAt: row.created_at,
              expiresAt: row.expires_at,
              urgent: false,
            })
          : null;
      if (isOpen(row.status)) {
        await this.finish(tx, row, to, reason, options.code ?? null, `topup.${to}`);
      }
      await tx.query("UPDATE topups SET next_check_at = $2 WHERE operation_id = $1", [
        row.operation_id,
        next,
      ]);
    });
  }

  /** The gateway gave no verdict: ask later, and hand the payment to staff once we have asked long enough. */
  private async recheck(
    t: Row,
    options: { urgent: boolean; claimsPaid: boolean; code: string | null },
  ): Promise<void> {
    await this.db.withTransaction(async (tx) => {
      const row = await this.lock(tx, t.operation_id);
      if (!row || isSettled(row.status)) return;
      const now = this.clock.now();
      let next: Date | null = null;
      if (!watchIsOver(now, row.created_at)) {
        next = nextCheckAt({
          now,
          createdAt: row.created_at,
          expiresAt: row.expires_at,
          urgent: options.urgent,
        });
      } else if (isOpen(row.status) || options.claimsPaid) {
        await this.flag(tx, row, "unresolved", options.code);
        return;
      }
      await tx.query(
        `UPDATE topups SET next_check_at = $2, last_psp_code = COALESCE($3, last_psp_code), updated_at = $4
          WHERE operation_id = $1`,
        [row.operation_id, next, options.code, now],
      );
    });
  }

  private async review(t: Row, reason: string, code: string | null): Promise<void> {
    await this.db.withTransaction(async (tx) => {
      const row = await this.lock(tx, t.operation_id);
      if (!row || isSettled(row.status)) return;
      await this.flag(tx, row, reason, code);
    });
  }

  private async flag(tx: Queryable, row: Row, reason: string, code: string | null): Promise<void> {
    await tx.query("UPDATE topups SET review_reason = $2 WHERE operation_id = $1", [
      row.operation_id,
      reason,
    ]);
    await this.finish(tx, row, "needs_review", reason, code, "topup.needs_review");
    this.log.warn(
      `top-up ${row.operation_id} needs review: ${reason}${code ? ` (gateway ${code})` : ""}`,
    );
  }

  /** A status without money: the operation, the top-up and the audit row change together. */
  private async finish(
    tx: Queryable,
    row: Row,
    to: Closed | "needs_review",
    reason: string,
    code: string | null,
    action: string,
  ): Promise<void> {
    await tx.query(
      `UPDATE topups SET next_check_at = NULL, last_psp_code = COALESCE($2, last_psp_code), updated_at = $3
        WHERE operation_id = $1`,
      [row.operation_id, code, this.clock.now()],
    );
    await this.setStatus(tx, row, to, { reason, pspCode: code });
    await this.audit.record(
      {
        actor: SYSTEM,
        action,
        // Targets the customer, so it shows in the staff view of that customer.
        target: { kind: "user", id: row.user_id },
        before: { status: row.status },
        after: {
          operationId: row.operation_id,
          status: to,
          reason,
          pspCode: code,
          amountMinor: row.amount_minor,
          psp: row.psp,
          authority: row.authority,
        },
      },
      tx,
    );
  }

  /** `result` is what staff see next to the operation, so it always names the gateway's payment. */
  private async setStatus(
    tx: Queryable,
    row: Row,
    status: TopupStatus,
    result: Record<string, unknown>,
  ): Promise<void> {
    await tx.query(
      "UPDATE operations SET status = $2, result = $3, updated_at = $4 WHERE id = $1",
      [
        row.operation_id,
        status,
        JSON.stringify({ psp: row.psp, authority: row.authority, ...result }),
        this.clock.now(),
      ],
    );
  }

  private async arm(id: string): Promise<void> {
    await this.db.query(
      `UPDATE topups t SET next_check_at = LEAST(t.next_check_at, $2::timestamptz)
         FROM operations o
        WHERE t.operation_id = $1 AND o.id = t.operation_id AND o.status <> ALL($3::text[])`,
      [id, new Date(this.clock.now().getTime() + TOPUP.claimMs), SETTLED],
    );
  }

  private async stopWatching(id: string): Promise<void> {
    await this.db.query(
      "UPDATE topups SET next_check_at = NULL WHERE operation_id = $1 AND next_check_at IS NOT NULL",
      [id],
    );
  }

  private async safely(id: string, evidence: Evidence): Promise<void> {
    try {
      await this.resolve(id, evidence);
    } catch (err) {
      this.log.error(
        `top-up ${id} (${evidence}) failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /** Row lock on the operation, then a fresh read: every change of status goes through here. */
  private async lock(tx: Queryable, id: string): Promise<Row | undefined> {
    await tx.query("SELECT 1 FROM operations WHERE id = $1 FOR UPDATE", [id]);
    return this.load(id, tx);
  }

  private async load(id: string, db: Queryable = this.db): Promise<Row | undefined> {
    return (await db.query<Row>(`${SELECT} WHERE t.operation_id = $1`, [id])).rows[0];
  }

  private async require(id: string): Promise<Row> {
    const row = await this.load(id);
    if (!row) throw new Error(`top-up ${id} vanished`);
    return row;
  }

  private async clearingAccount(tx: Queryable): Promise<string> {
    const res = await tx.query<{ id: string }>(
      `SELECT a.id FROM accounts a
         JOIN pockets p ON p.id = a.pocket_id
         JOIN owners o ON o.id = p.owner_id
        WHERE o.kind = 'system' AND p.code = 'psp_clearing' AND a.asset_id = 'rial'
          AND a.state = 'free' AND a.lot_id IS NULL`,
    );
    const id = res.rows[0]?.id;
    if (!id) throw new Error("no psp_clearing account: run seed:reference");
    return id;
  }

  /** A payment is only ever resolved through the gateway that made it. */
  private isMine(row: Row): boolean {
    return row.psp === this.gateway.id && row.psp_sandbox === this.gateway.sandbox;
  }

  private returnUrl(id: string | null): string {
    const url = new URL(RETURN_PATH, this.config.env.CLIENT_ORIGIN);
    if (id) url.searchParams.set("id", id);
    return url.href;
  }

  private view(row: Row) {
    const payable =
      row.status === "pending" &&
      this.isMine(row) &&
      this.clock.now().getTime() < row.expires_at.getTime();
    return {
      id: row.operation_id,
      status: row.status,
      amountMinor: row.amount_minor,
      pocketId: row.pocket_id,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      transactionRef: row.ledger_ref,
      gatewayRefId: row.ref_id,
      cardMasked: row.card_pan_masked,
      redirectUrl: payable && row.authority ? this.gateway.redirectUrl(row.authority) : null,
    };
  }
}
