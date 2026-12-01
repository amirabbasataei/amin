import { Inject, Injectable } from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import type { AuthContext } from "../identity/current-user";
import { Clock } from "../platform/clock/clock";
import { Db, type Queryable } from "../platform/db/db";
import { DomainError } from "../platform/errors/domain-error";
import { PolicyService } from "../policy/policy.service";
import { POCKETS } from "./wallet.config";
import { POCKET_COLUMNS, WalletService, type PocketRow } from "./wallet.service";

interface Origin {
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

export interface CreatePocketInput {
  name: string;
  color?: string;
  icon?: string;
  goalMinor?: string;
}

export interface PatchPocketInput {
  name?: string;
  color?: string;
  icon?: string;
  /** `null` removes the goal. */
  goalMinor?: string | null;
}

const auditShape = (p: PocketRow) => ({
  name: p.name,
  color: p.color,
  icon: p.icon,
  goalMinor: p.goal_minor,
  lockedUntil: p.locked_until ? p.locked_until.toISOString() : null,
});

/**
 * The customer's own pockets. Every statement carries `owner_id`, so someone else's id is a 404 and the
 * client never names an owner. The rules (migration, suspension, goal pockets only, KYC for a lock) come
 * from the policy engine, and the lock's end is read against the server clock.
 */
@Injectable()
export class PocketsService {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(PolicyService) private readonly policy: PolicyService,
    @Inject(WalletService) private readonly wallet: WalletService,
  ) {}

  async create(user: AuthContext, input: CreatePocketInput, origin: Origin) {
    const id = await this.db.withTransaction(async (tx) => {
      // Serialize this customer's pocket creation so the count below cannot be passed by two requests at once.
      await tx.query("SELECT 1 FROM owners WHERE id = $1 FOR UPDATE", [user.ownerId]);
      const ctx = await this.policy.loadContext(user.userId, user.ownerId, tx);
      this.policy.require(ctx, { op: "edit_pocket", assetId: "rial" });

      const count = await tx.query<{ n: string }>(
        "SELECT count(*) AS n FROM pockets WHERE owner_id = $1 AND kind = 'goal'",
        [user.ownerId],
      );
      if (Number(count.rows[0]?.n ?? 0) >= POCKETS.maxGoals) {
        throw new DomainError("POCKET_LIMIT", undefined, { max: POCKETS.maxGoals });
      }
      const res = await tx.query<{ id: string }>(
        `INSERT INTO pockets (owner_id, kind, product, name, color, icon, goal_minor)
         VALUES ($1, 'goal', 'kif', $2, $3, $4, $5) RETURNING id`,
        [
          user.ownerId,
          input.name,
          input.color ?? POCKETS.defaultColor,
          input.icon ?? POCKETS.defaultIcon,
          input.goalMinor ?? null,
        ],
      );
      const created = res.rows[0]?.id;
      if (!created) throw new Error("pocket insert returned no id");
      await this.audit.record(
        {
          actor: { kind: "user", id: user.userId },
          action: "pocket.created",
          target: { kind: "pocket", id: created },
          after: { name: input.name, goalMinor: input.goalMinor ?? null },
          ...origin,
        },
        tx,
      );
      return created;
    });
    return this.view(user, id);
  }

  async update(user: AuthContext, pocketId: string, input: PatchPocketInput, origin: Origin) {
    await this.db.withTransaction(async (tx) => {
      const before = await this.lockOwned(tx, user, pocketId);
      const ctx = await this.policy.loadContext(user.userId, user.ownerId, tx);
      this.policy.require(ctx, { op: "edit_pocket", assetId: "rial", pocketId });

      const next = {
        name: input.name ?? before.name,
        color: input.color ?? before.color,
        icon: input.icon ?? before.icon,
        goal: input.goalMinor === undefined ? before.goal_minor : input.goalMinor,
      };
      const res = await tx.query<PocketRow>(
        `UPDATE pockets SET name = $3, color = $4, icon = $5, goal_minor = $6
          WHERE id = $1 AND owner_id = $2 RETURNING ${POCKET_COLUMNS}`,
        [pocketId, user.ownerId, next.name, next.color, next.icon, next.goal],
      );
      const after = res.rows[0];
      if (!after) throw new DomainError("NOT_FOUND");
      await this.audit.record(
        {
          actor: { kind: "user", id: user.userId },
          action: "pocket.updated",
          target: { kind: "pocket", id: pocketId },
          before: auditShape(before),
          after: auditShape(after),
          ...origin,
        },
        tx,
      );
    });
    return this.view(user, pocketId);
  }

  /**
   * Locks a goal pocket until `until`. It cannot be undone: no route lifts a lock, and a later request can
   * only push the end further out. The caller has already passed step-up (`@RequireStepUp("pocket_lock")`).
   */
  async lock(user: AuthContext, pocketId: string, until: Date, origin: Origin) {
    await this.db.withTransaction(async (tx) => {
      const before = await this.lockOwned(tx, user, pocketId);
      const ctx = await this.policy.loadContext(user.userId, user.ownerId, tx);
      this.policy.require(ctx, { op: "lock_pocket", assetId: "rial", pocketId });

      const now = this.clock.now();
      if (until.getTime() <= now.getTime() || until.getTime() > now.getTime() + POCKETS.maxLockMs) {
        throw new DomainError("VALIDATION", undefined, {
          issues: [
            {
              path: "body.until",
              code: "custom",
              message: "The end of the lock must be in the future, within ten years",
            },
          ],
        });
      }
      const current = before.locked_until;
      if (current && current.getTime() > now.getTime() && until.getTime() <= current.getTime()) {
        // A lock never gets shorter: the pocket stays locked until the date it already has.
        throw new DomainError("POCKET_LOCKED", undefined, { until: current.toISOString() });
      }
      const res = await tx.query<PocketRow>(
        `UPDATE pockets SET locked_until = $3 WHERE id = $1 AND owner_id = $2 RETURNING ${POCKET_COLUMNS}`,
        [pocketId, user.ownerId, until],
      );
      const after = res.rows[0];
      if (!after) throw new DomainError("NOT_FOUND");
      await this.audit.record(
        {
          actor: { kind: "user", id: user.userId },
          action: "pocket.locked",
          target: { kind: "pocket", id: pocketId },
          before: auditShape(before),
          after: auditShape(after),
          ...origin,
        },
        tx,
      );
    });
    return this.view(user, pocketId);
  }

  /** The owner's pocket row, locked for update; someone else's id looks like a missing one. */
  private async lockOwned(tx: Queryable, user: AuthContext, pocketId: string): Promise<PocketRow> {
    const res = await tx.query<PocketRow>(
      `SELECT ${POCKET_COLUMNS} FROM pockets WHERE id = $1 AND owner_id = $2 FOR UPDATE`,
      [pocketId, user.ownerId],
    );
    const row = res.rows[0];
    if (!row) throw new DomainError("NOT_FOUND");
    return row;
  }

  private async view(user: AuthContext, pocketId: string) {
    const view = await this.wallet.pocket(user, pocketId);
    if (!view) throw new DomainError("NOT_FOUND");
    return view;
  }
}
