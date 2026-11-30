import { Inject, Injectable } from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import { Clock } from "../platform/clock/clock";
import { Db, type Queryable } from "../platform/db/db";
import { DomainError } from "../platform/errors/domain-error";
import { PasswordService } from "./password.service";
import type { Origin } from "./staff-auth.service";
import { StaffSessionService } from "./staff-session.service";
import type { StaffContext } from "./staff.decorators";

export interface StaffRow {
  id: string;
  login: string;
  full_name: string;
  role_id: string;
  status: "active" | "disabled";
  must_change_password: boolean;
  totp_enrolled_at: Date | null;
  created_at: Date;
}

const COLUMNS = `id, login, full_name, role_id, status, must_change_password, totp_enrolled_at, created_at`;

/**
 * Staff CRUD for `staff.manage`. Accounts are disabled, never deleted (the audit log points at them). Every
 * change is audited in the same transaction with before/after (never a password or secret). Rules that
 * keep the organisation from locking itself out: nobody changes their own role or disables themselves,
 * and the last active super_admin can be neither demoted nor disabled. Role changes and creating a
 * super_admin are for super_admins only, whatever other roles may later hold `staff.manage`; once
 * maker-checker exists (Phase 14) the role change becomes a pending approval instead.
 */
@Injectable()
export class StaffService {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(PasswordService) private readonly passwords: PasswordService,
    @Inject(StaffSessionService) private readonly sessions: StaffSessionService,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  async list(): Promise<StaffRow[]> {
    const res = await this.db.query<StaffRow>(`SELECT ${COLUMNS} FROM staff_users ORDER BY login`);
    return res.rows;
  }

  async get(id: string): Promise<StaffRow> {
    const res = await this.db.query<StaffRow>(`SELECT ${COLUMNS} FROM staff_users WHERE id = $1`, [
      id,
    ]);
    const row = res.rows[0];
    if (!row) throw new DomainError("NOT_FOUND");
    return row;
  }

  async roles(): Promise<
    Array<{ id: string; name_fa: string; name_en: string; permissions: string[] }>
  > {
    const res = await this.db.query<{
      id: string;
      name_fa: string;
      name_en: string;
      permissions: string[];
    }>(
      `SELECT r.id, r.name_fa, r.name_en,
              COALESCE(array_agg(p.permission ORDER BY p.permission) FILTER (WHERE p.permission IS NOT NULL), '{}') AS permissions
         FROM staff_roles r LEFT JOIN staff_role_permissions p ON p.role_id = r.id
        GROUP BY r.id ORDER BY r.id`,
    );
    return res.rows;
  }

  async create(
    input: { login: string; fullName: string; roleId: string; initialPassword: string },
    actor: StaffContext,
    origin: Origin,
  ): Promise<StaffRow> {
    const login = input.login.trim().toLowerCase();
    const fullName = input.fullName.trim();
    if (input.roleId === "super_admin") this.assertSuperAdmin(actor);
    this.passwords.assertAcceptable(input.initialPassword, { login, fullName });
    const passwordHash = await this.passwords.hash(input.initialPassword);
    const now = this.clock.now();

    return this.db.withTransaction(async (tx) => {
      await this.assertRoleExists(tx, input.roleId);
      const inserted = await tx.query<StaffRow>(
        `INSERT INTO staff_users (login, full_name, role_id, password_hash, must_change_password, created_by, created_at, updated_at)
         VALUES ($1,$2,$3,$4,true,$5,$6,$6)
         ON CONFLICT (login) DO NOTHING
         RETURNING ${COLUMNS}`,
        [login, fullName, input.roleId, passwordHash, actor.staffId, now],
      );
      const row = inserted.rows[0];
      if (!row) throw new DomainError("CONFLICT", "A staff member with this login already exists");
      await this.record(tx, actor, origin, "staff.created", row.id, null, {
        login,
        fullName,
        roleId: input.roleId,
      });
      return row;
    });
  }

  async update(
    id: string,
    patch: { fullName?: string; status?: "active" | "disabled" },
    actor: StaffContext,
    origin: Origin,
  ): Promise<StaffRow> {
    if (patch.status === "disabled" && id === actor.staffId) {
      throw new DomainError("CONFLICT", "You cannot disable your own account");
    }
    const row = await this.db.withTransaction(async (tx) => {
      const before = await this.lock(tx, id);
      if (
        patch.status === "disabled" &&
        before.role_id === "super_admin" &&
        before.status === "active"
      ) {
        await this.assertAnotherSuperAdmin(tx, id);
      }
      const updated = await tx.query<StaffRow>(
        `UPDATE staff_users
            SET full_name = COALESCE($2, full_name), status = COALESCE($3, status), updated_at = $4
          WHERE id = $1 RETURNING ${COLUMNS}`,
        [id, patch.fullName?.trim() ?? null, patch.status ?? null, this.clock.now()],
      );
      const after = updated.rows[0] as StaffRow;
      await this.record(
        tx,
        actor,
        origin,
        patch.status && patch.status !== before.status
          ? `staff.${patch.status === "disabled" ? "disabled" : "enabled"}`
          : "staff.updated",
        id,
        { fullName: before.full_name, status: before.status },
        { fullName: after.full_name, status: after.status },
      );
      return after;
    });
    if (row.status === "disabled") await this.sessions.revokeAll(id, "disabled");
    return row;
  }

  async changeRole(
    id: string,
    roleId: string,
    actor: StaffContext,
    origin: Origin,
  ): Promise<StaffRow> {
    this.assertSuperAdmin(actor);
    if (id === actor.staffId) {
      throw new DomainError("CONFLICT", "Your role must be changed by another super admin");
    }
    return this.db.withTransaction(async (tx) => {
      await this.assertRoleExists(tx, roleId);
      const before = await this.lock(tx, id);
      if (before.role_id === roleId) return before;
      if (before.role_id === "super_admin" && before.status === "active") {
        await this.assertAnotherSuperAdmin(tx, id);
      }
      const updated = await tx.query<StaffRow>(
        `UPDATE staff_users SET role_id = $2, updated_at = $3 WHERE id = $1 RETURNING ${COLUMNS}`,
        [id, roleId, this.clock.now()],
      );
      await this.record(
        tx,
        actor,
        origin,
        "staff.role_changed",
        id,
        { roleId: before.role_id },
        { roleId },
      );
      return updated.rows[0] as StaffRow;
    });
  }

  /** An administrator sets a new one-time password; the member must replace it at next sign-in. */
  async resetPassword(
    id: string,
    newPassword: string,
    actor: StaffContext,
    origin: Origin,
  ): Promise<void> {
    if (id === actor.staffId)
      throw new DomainError("CONFLICT", "Change your own password under /admin/me/password");
    const target = await this.get(id);
    this.passwords.assertAcceptable(newPassword, {
      login: target.login,
      fullName: target.full_name,
    });
    const passwordHash = await this.passwords.hash(newPassword);
    await this.db.withTransaction(async (tx) => {
      await this.lock(tx, id);
      await tx.query(
        "UPDATE staff_users SET password_hash = $2, must_change_password = true, updated_at = $3 WHERE id = $1",
        [id, passwordHash, this.clock.now()],
      );
      await this.record(tx, actor, origin, "staff.password_reset", id, null, null);
    });
    await this.sessions.revokeAll(id, "password_changed");
  }

  /** Lost device and no recovery codes: removes the authenticator so the member enrols a new one at sign-in. */
  async resetTotp(id: string, actor: StaffContext, origin: Origin): Promise<void> {
    if (id === actor.staffId)
      throw new DomainError("CONFLICT", "You cannot reset your own authenticator");
    await this.db.withTransaction(async (tx) => {
      await this.lock(tx, id);
      await tx.query(
        `UPDATE staff_users
            SET totp_secret_enc = NULL, totp_enrolled_at = NULL, totp_last_step = NULL, updated_at = $2
          WHERE id = $1`,
        [id, this.clock.now()],
      );
      await tx.query("DELETE FROM staff_recovery_codes WHERE staff_id = $1", [id]);
      await this.record(tx, actor, origin, "staff.totp_reset", id, null, null);
    });
    await this.sessions.revokeAll(id, "revoked");
  }

  /** The member replaces their own password. Ends every other session of theirs. */
  async changeOwnPassword(
    staff: StaffContext,
    currentPassword: string,
    newPassword: string,
    origin: Origin,
  ): Promise<void> {
    const res = await this.db.query<{ password_hash: string }>(
      "SELECT password_hash FROM staff_users WHERE id = $1",
      [staff.staffId],
    );
    const hash = res.rows[0]?.password_hash;
    if (!hash || !(await this.passwords.verify(hash, currentPassword))) {
      await this.audit.record({
        actor: { kind: "staff", id: staff.staffId },
        action: "staff.password_change_failed",
        target: { kind: "staff", id: staff.staffId },
        ip: origin.ip,
        userAgent: origin.userAgent,
        requestId: origin.requestId,
      });
      throw new DomainError("INVALID_CREDENTIALS");
    }
    if (currentPassword === newPassword) {
      throw new DomainError("PASSWORD_POLICY", undefined, { reason: "same_as_current" });
    }
    this.passwords.assertAcceptable(newPassword, { login: staff.login, fullName: staff.fullName });
    const passwordHash = await this.passwords.hash(newPassword);
    await this.db.withTransaction(async (tx) => {
      await tx.query(
        "UPDATE staff_users SET password_hash = $2, must_change_password = false, updated_at = $3 WHERE id = $1",
        [staff.staffId, passwordHash, this.clock.now()],
      );
      await this.record(tx, staff, origin, "staff.password_changed", staff.staffId, null, null);
    });
    await this.sessions.revokeAll(staff.staffId, "password_changed", staff.handle);
  }

  // ------------------------------------------------------------------ rules

  private assertSuperAdmin(actor: StaffContext): void {
    if (actor.roleId !== "super_admin") {
      throw new DomainError("FORBIDDEN", undefined, { reason: "super_admin_only" });
    }
  }

  private async assertRoleExists(tx: Queryable, roleId: string): Promise<void> {
    const res = await tx.query("SELECT 1 FROM staff_roles WHERE id = $1", [roleId]);
    if (res.rowCount === 0) {
      throw new DomainError("VALIDATION", undefined, {
        issues: [{ path: "body.roleId", code: "invalid_value", message: "Unknown role" }],
      });
    }
  }

  /** Locks the row (so concurrent changes to one member queue) and returns it, or 404. */
  private async lock(tx: Queryable, id: string): Promise<StaffRow> {
    const res = await tx.query<StaffRow>(
      `SELECT ${COLUMNS} FROM staff_users WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const row = res.rows[0];
    if (!row) throw new DomainError("NOT_FOUND");
    return row;
  }

  /** Locks every active super_admin and refuses unless one other than `exceptId` remains. */
  private async assertAnotherSuperAdmin(tx: Queryable, exceptId: string): Promise<void> {
    const res = await tx.query<{ id: string }>(
      "SELECT id FROM staff_users WHERE role_id = 'super_admin' AND status = 'active' ORDER BY id FOR UPDATE",
    );
    if (!res.rows.some((r) => r.id !== exceptId)) {
      throw new DomainError("CONFLICT", "At least one active super admin must remain");
    }
  }

  private record(
    tx: Queryable,
    who: StaffContext,
    origin: Origin,
    action: string,
    targetId: string,
    before: unknown,
    after: unknown,
  ) {
    return this.audit.record(
      {
        actor: { kind: "staff", id: who.staffId },
        action,
        target: { kind: "staff", id: targetId },
        ...(before !== null ? { before } : {}),
        ...(after !== null ? { after } : {}),
        ip: origin.ip,
        userAgent: origin.userAgent,
        requestId: origin.requestId,
      },
      tx,
    );
  }
}
