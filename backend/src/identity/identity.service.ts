import { Inject, Injectable } from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import { Db } from "../platform/db/db";
import { ensureDefaultPockets } from "../wallet/default-pockets";

export interface UserRow {
  id: string;
  phone_e164: string;
  full_name: string | null;
  kyc_level: number;
  status: "active" | "suspended" | "closed";
}

export interface SignedInUser {
  user: UserRow;
  ownerId: string;
  created: boolean;
}

interface Origin {
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

/** Users and their owner rows. The first verified code for a number creates the account. */
@Injectable()
export class IdentityService {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /**
   * Finds the user for a number whose ownership was just proven by a one-time code, or creates the user
   * and its owner row (and the audit entry) in one transaction. Safe against two first sign-ins racing.
   */
  async findOrCreateByPhone(phoneE164: string, origin: Origin): Promise<SignedInUser> {
    return this.db.withTransaction(async (tx) => {
      const inserted = await tx.query<UserRow>(
        `INSERT INTO users (phone_e164) VALUES ($1)
         ON CONFLICT (phone_e164) DO NOTHING
         RETURNING id, phone_e164, full_name, kyc_level, status`,
        [phoneE164],
      );
      const created = inserted.rows[0];
      const user =
        created ??
        (
          await tx.query<UserRow>(
            "SELECT id, phone_e164, full_name, kyc_level, status FROM users WHERE phone_e164 = $1",
            [phoneE164],
          )
        ).rows[0];
      if (!user) throw new Error("user lookup failed after upsert");

      await tx.query(
        `INSERT INTO owners (kind, ref_id) VALUES ('user', $1)
         ON CONFLICT (kind, ref_id) DO NOTHING`,
        [user.id],
      );
      const owner = await tx.query<{ id: string }>(
        "SELECT id FROM owners WHERE kind = 'user' AND ref_id = $1",
        [user.id],
      );
      const ownerId = owner.rows[0]?.id;
      if (!ownerId) throw new Error("owner lookup failed after upsert");
      // Idempotent: also gives customers who signed up before the wallet existed their pockets.
      await ensureDefaultPockets(tx, ownerId);

      if (created) {
        await this.audit.record(
          {
            actor: { kind: "user", id: user.id },
            action: "user.created",
            target: { kind: "user", id: user.id },
            ip: origin.ip,
            userAgent: origin.userAgent,
            requestId: origin.requestId,
          },
          tx,
        );
      }
      return { user, ownerId, created: created !== undefined };
    });
  }

  async findById(userId: string): Promise<UserRow | null> {
    const res = await this.db.query<UserRow>(
      "SELECT id, phone_e164, full_name, kyc_level, status FROM users WHERE id = $1",
      [userId],
    );
    return res.rows[0] ?? null;
  }

  async ownerIdOf(userId: string): Promise<string> {
    const res = await this.db.query<{ id: string }>(
      "SELECT id FROM owners WHERE kind = 'user' AND ref_id = $1",
      [userId],
    );
    const id = res.rows[0]?.id;
    if (!id) throw new Error("user has no owner row");
    return id;
  }

  /** Writes an `auth.*` audit entry for a user (login, logout, session revoked, step-up). */
  async auditAuth(
    action:
      "auth.login" | "auth.login_passkey" | "auth.logout" | "auth.session_revoked" | "auth.step_up",
    userId: string,
    origin: Origin,
    target?: { kind: string; id: string },
    after?: Record<string, unknown>,
  ): Promise<void> {
    await this.audit.record({
      actor: { kind: "user", id: userId },
      action,
      target: target ?? { kind: "user", id: userId },
      ...(after ? { after } : {}),
      ip: origin.ip,
      userAgent: origin.userAgent,
      requestId: origin.requestId,
    });
  }
}
