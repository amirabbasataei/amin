import { Inject, Injectable } from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import { toAsciiDigits } from "../identity/phone";
import { Clock } from "../platform/clock/clock";
import { CryptoService } from "../platform/crypto/crypto.service";
import { Db, type Queryable } from "../platform/db/db";
import { DomainError } from "../platform/errors/domain-error";
import { KV_STORE, type KvStore } from "../platform/kv/kv";
import { PasswordService } from "./password.service";
import { StaffSessionService, type StaffSessionRecord } from "./staff-session.service";
import type { StaffContext } from "./staff.decorators";
import { STAFF_LOGIN } from "./staff.config";
import { normaliseRecoveryCode, TotpService } from "./totp.service";

export interface Origin {
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

interface LoginRow {
  id: string;
  password_hash: string;
  status: string;
  must_change_password: boolean;
  totp_enrolled_at: Date | null;
}

interface SecondFactorRow {
  id: string;
  totp_secret_enc: string | null;
  totp_last_step: string | null;
}

export type SecondFactor = "totp" | "recovery_code";

/**
 * Staff sign-in: password, then TOTP or a recovery code (or first-time enrolment), then a verified
 * session. The failure counters are incremented BEFORE the comparison, so parallel guesses cannot beat
 * the limit; a code is consumed with an atomic UPDATE, so it works once. Wrong login and wrong password
 * look the same (and cost the same: an unknown login still runs one Argon2 verification).
 */
@Injectable()
export class StaffAuthService {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(PasswordService) private readonly passwords: PasswordService,
    @Inject(TotpService) private readonly totp: TotpService,
    @Inject(StaffSessionService) private readonly sessions: StaffSessionService,
    @Inject(CryptoService) private readonly crypto: CryptoService,
    @Inject(KV_STORE) private readonly kv: KvStore,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  // ------------------------------------------------------------------ password step

  /**
   * Checks the password and starts a partial session. `previousSid` (the cookie the browser sent) is ended
   * first, so signing in again rotates the session id.
   */
  async login(
    loginName: string,
    password: string,
    origin: Origin,
    previousSid: string | undefined,
  ): Promise<{
    sid: string;
    next: "totp" | "enroll";
    mustChangePassword: boolean;
    sessionId: string;
  }> {
    const login = loginName.trim().toLowerCase();
    const loginKey = this.crypto.hmac("staff-login", login);

    if (origin.ip) {
      const ipKey = `slogin:ip:${this.crypto.hmac("staff-ip", origin.ip)}`;
      if (
        (await this.kv.incr(ipKey, STAFF_LOGIN.ipAttempts.windowMs)) > STAFF_LOGIN.ipAttempts.max
      ) {
        throw new DomainError("RATE_LIMITED", undefined, {
          retryAfterSeconds: Math.ceil(STAFF_LOGIN.ipAttempts.windowMs / 1000),
        });
      }
    }
    await this.assertNotLocked(`slogin:lock:${loginKey}`);
    const failures = await this.kv.incr(`slogin:fail:${loginKey}`, STAFF_LOGIN.failureWindowMs);
    if (failures > STAFF_LOGIN.maxPasswordFailures) {
      await this.kv.set(`slogin:lock:${loginKey}`, "1", STAFF_LOGIN.lockoutMs);
      await this.audit.record({
        actor: { kind: "system" },
        action: "staff.login_locked",
        target: { kind: "staff_login", id: loginKey },
        ip: origin.ip,
        userAgent: origin.userAgent,
        requestId: origin.requestId,
      });
      throw this.locked();
    }

    const found = await this.db.query<LoginRow>(
      `SELECT id, password_hash, status, must_change_password, totp_enrolled_at
         FROM staff_users WHERE login = $1`,
      [login],
    );
    const row = found.rows[0];
    const passwordOk = row
      ? await this.passwords.verify(row.password_hash, password)
      : await this.passwords.verifyDummy(password);
    if (!row || !passwordOk || row.status !== "active") {
      await this.audit.record({
        actor: row ? { kind: "staff", id: row.id } : { kind: "system" },
        action: "staff.login_failed",
        target: { kind: "staff_login", id: loginKey },
        after: { reason: !row ? "unknown_login" : !passwordOk ? "wrong_password" : "disabled" },
        ip: origin.ip,
        userAgent: origin.userAgent,
        requestId: origin.requestId,
      });
      throw new DomainError("INVALID_CREDENTIALS");
    }

    await this.kv.del(`slogin:fail:${loginKey}`);
    if (previousSid !== undefined) await this.sessions.revokeBySid(previousSid, "revoked");
    const { sid, record } = await this.sessions.createPartial(row.id, origin);
    await this.audit.record({
      actor: { kind: "staff", id: row.id },
      action: "staff.login_password_ok",
      target: { kind: "staff", id: row.id },
      after: { sessionId: record.id },
      ip: origin.ip,
      userAgent: origin.userAgent,
      requestId: origin.requestId,
    });
    return {
      sid,
      next: row.totp_enrolled_at ? "totp" : "enroll",
      mustChangePassword: row.must_change_password,
      sessionId: record.id,
    };
  }

  // ------------------------------------------------------------------ second factor

  /**
   * Verifies a 6-digit authenticator code or a recovery code for a member whose password is already proven
   * (partial session or re-auth). Throws `TOTP_INVALID`, or `STAFF_LOCKED` after too many wrong codes.
   * An authenticator code works once: a step at or before the last accepted one is refused (replay).
   */
  async checkSecondFactor(staffId: string, rawCode: string, origin: Origin): Promise<SecondFactor> {
    await this.assertNotLocked(`stotp:lock:${staffId}`);
    const failures = await this.kv.incr(`stotp:fail:${staffId}`, STAFF_LOGIN.failureWindowMs);
    if (failures > STAFF_LOGIN.maxSecondFactorFailures) {
      await this.kv.set(`stotp:lock:${staffId}`, "1", STAFF_LOGIN.lockoutMs);
      await this.sessions.revokeAll(staffId, "revoked");
      await this.audit.record({
        actor: { kind: "staff", id: staffId },
        action: "staff.second_factor_locked",
        target: { kind: "staff", id: staffId },
        ip: origin.ip,
        userAgent: origin.userAgent,
        requestId: origin.requestId,
      });
      throw this.locked();
    }

    const code = toAsciiDigits(rawCode.trim());
    let method: SecondFactor | null = null;
    if (/^\d{6}$/.test(code)) {
      method = (await this.consumeTotp(staffId, code)) ? "totp" : null;
    } else {
      const recovery = normaliseRecoveryCode(rawCode);
      if (recovery)
        method = (await this.consumeRecoveryCode(staffId, recovery)) ? "recovery_code" : null;
    }
    if (!method) {
      await this.audit.record({
        actor: { kind: "staff", id: staffId },
        action: "staff.second_factor_failed",
        target: { kind: "staff", id: staffId },
        ip: origin.ip,
        userAgent: origin.userAgent,
        requestId: origin.requestId,
      });
      throw new DomainError("TOTP_INVALID");
    }
    await this.kv.del(`stotp:fail:${staffId}`);
    return method;
  }

  private async consumeTotp(staffId: string, code: string): Promise<boolean> {
    const res = await this.db.query<SecondFactorRow>(
      "SELECT id, totp_secret_enc, totp_last_step FROM staff_users WHERE id = $1",
      [staffId],
    );
    const row = res.rows[0];
    if (!row?.totp_secret_enc) return false;
    const last = row.totp_last_step === null ? null : Number(row.totp_last_step);
    const checked = await this.totp.check(this.totp.open(staffId, row.totp_secret_enc), code, last);
    if (!checked.valid) return false;
    return this.advanceStep(this.db, staffId, checked.step);
  }

  /** Atomic replay guard: only one caller can move the last accepted step forward. */
  private async advanceStep(db: Queryable, staffId: string, step: number): Promise<boolean> {
    const moved = await db.query(
      `UPDATE staff_users SET totp_last_step = $2
        WHERE id = $1 AND (totp_last_step IS NULL OR totp_last_step < $2)`,
      [staffId, step],
    );
    return moved.rowCount === 1;
  }

  private async consumeRecoveryCode(staffId: string, code: string): Promise<boolean> {
    const used = await this.db.query(
      `UPDATE staff_recovery_codes SET used_at = $3
        WHERE staff_id = $1 AND code_hash = $2 AND used_at IS NULL`,
      [staffId, this.totp.hashRecoveryCode(code), this.clock.now()],
    );
    return used.rowCount === 1;
  }

  /** Finishes the sign-in of a partial session: second factor, then a verified session with a new cookie. */
  async completeLogin(
    staff: StaffContext,
    code: string,
    origin: Origin,
    sid: string,
  ): Promise<{ sid: string; method: SecondFactor; recoveryCodesLeft: number }> {
    if (staff.verified) throw new DomainError("CONFLICT", "Session is already verified");
    if (!staff.totpEnrolled) throw new DomainError("TOTP_REQUIRED", undefined, { enrolled: false });
    const method = await this.checkSecondFactor(staff.staffId, code, origin);
    const promoted = await this.sessions.promote(sid);
    if (!promoted) throw new DomainError("UNAUTHENTICATED");
    const left = await this.recoveryCodesLeft(staff.staffId);
    await this.audit.record({
      actor: { kind: "staff", id: staff.staffId },
      action: method === "recovery_code" ? "staff.login_recovery_code" : "staff.login",
      target: { kind: "staff", id: staff.staffId },
      after: {
        sessionId: promoted.record.id,
        ...(method === "recovery_code" ? { recoveryCodesLeft: left } : {}),
      },
      ip: origin.ip,
      userAgent: origin.userAgent,
      requestId: origin.requestId,
    });
    return { sid: promoted.sid, method, recoveryCodesLeft: left };
  }

  /** Confirms a fresh second factor for a verified session: opens the re-auth window. */
  async reauthenticate(staff: StaffContext, code: string, origin: Origin): Promise<void> {
    const method = await this.checkSecondFactor(staff.staffId, code, origin);
    await this.sessions.markReauthenticated(staff.handle);
    await this.audit.record({
      actor: { kind: "staff", id: staff.staffId },
      action: "staff.reauth",
      target: { kind: "staff", id: staff.staffId },
      after: { method },
      ip: origin.ip,
      userAgent: origin.userAgent,
      requestId: origin.requestId,
    });
  }

  async recoveryCodesLeft(staffId: string): Promise<number> {
    const res = await this.db.query<{ n: string }>(
      "SELECT count(*) AS n FROM staff_recovery_codes WHERE staff_id = $1 AND used_at IS NULL",
      [staffId],
    );
    return Number(res.rows[0]?.n ?? 0);
  }

  // ------------------------------------------------------------------ enrolment

  /** Starts enrolment: a new secret, kept (sealed) only for the life of the partial session. */
  async beginEnrollment(staff: StaffContext): Promise<{ secret: string; otpauthUri: string }> {
    this.assertEnrollable(staff);
    const secret = this.totp.newSecret();
    await this.sessions.setPendingEnrollment(staff.handle, this.totp.seal(staff.staffId, secret));
    return { secret, otpauthUri: this.totp.uri(secret, staff.login) };
  }

  /**
   * Proves the member's authenticator works: stores the secret, issues the ten recovery codes (shown once) and
   * upgrades the session. The code used here counts as used (a replay of it is refused).
   */
  async confirmEnrollment(
    staff: StaffContext,
    code: string,
    origin: Origin,
    sid: string,
  ): Promise<{ sid: string; recoveryCodes: string[] }> {
    this.assertEnrollable(staff);
    const sealed = await this.sessions.getPendingEnrollment(staff.handle);
    if (!sealed) throw new DomainError("BAD_REQUEST", "Start enrolment first");
    const secret = this.totp.open(staff.staffId, sealed);

    await this.assertNotLocked(`stotp:lock:${staff.staffId}`);
    if (
      (await this.kv.incr(`stotp:fail:${staff.staffId}`, STAFF_LOGIN.failureWindowMs)) >
      STAFF_LOGIN.maxSecondFactorFailures
    ) {
      await this.kv.set(`stotp:lock:${staff.staffId}`, "1", STAFF_LOGIN.lockoutMs);
      throw this.locked();
    }
    const checked = await this.totp.check(secret, toAsciiDigits(code.trim()), null);
    if (!checked.valid) throw new DomainError("TOTP_INVALID");

    const codes = this.totp.newRecoveryCodes();
    const now = this.clock.now();
    await this.db.withTransaction(async (tx) => {
      const stored = await tx.query(
        `UPDATE staff_users
            SET totp_secret_enc = $2, totp_enrolled_at = $3, totp_last_step = $4, updated_at = $3
          WHERE id = $1 AND totp_secret_enc IS NULL`,
        [staff.staffId, this.totp.seal(staff.staffId, secret), now, checked.step],
      );
      if (stored.rowCount !== 1) throw new DomainError("TOTP_ALREADY_ENROLLED");
      for (const c of codes) {
        await tx.query(
          "INSERT INTO staff_recovery_codes (staff_id, code_hash, created_at) VALUES ($1,$2,$3)",
          [staff.staffId, this.totp.hashRecoveryCode(c), now],
        );
      }
      await this.audit.record(
        {
          actor: { kind: "staff", id: staff.staffId },
          action: "staff.totp_enrolled",
          target: { kind: "staff", id: staff.staffId },
          ip: origin.ip,
          userAgent: origin.userAgent,
          requestId: origin.requestId,
        },
        tx,
      );
    });
    await this.kv.del(`stotp:fail:${staff.staffId}`);

    const promoted = await this.sessions.promote(sid);
    if (!promoted) throw new DomainError("UNAUTHENTICATED");
    return { sid: promoted.sid, recoveryCodes: codes };
  }

  private assertEnrollable(staff: StaffContext): void {
    if (staff.verified) throw new DomainError("CONFLICT", "Session is already verified");
    if (staff.totpEnrolled) throw new DomainError("TOTP_ALREADY_ENROLLED");
  }

  /** Replaces the member's recovery codes (the old ones stop working). Needs a fresh re-auth at the route. */
  async regenerateRecoveryCodes(staff: StaffContext, origin: Origin): Promise<string[]> {
    const codes = this.totp.newRecoveryCodes();
    const now = this.clock.now();
    await this.db.withTransaction(async (tx) => {
      await tx.query("DELETE FROM staff_recovery_codes WHERE staff_id = $1", [staff.staffId]);
      for (const c of codes) {
        await tx.query(
          "INSERT INTO staff_recovery_codes (staff_id, code_hash, created_at) VALUES ($1,$2,$3)",
          [staff.staffId, this.totp.hashRecoveryCode(c), now],
        );
      }
      await this.audit.record(
        {
          actor: { kind: "staff", id: staff.staffId },
          action: "staff.recovery_codes_regenerated",
          target: { kind: "staff", id: staff.staffId },
          ip: origin.ip,
          userAgent: origin.userAgent,
          requestId: origin.requestId,
        },
        tx,
      );
    });
    return codes;
  }

  // ------------------------------------------------------------------ logout

  async logout(sid: string | undefined, origin: Origin): Promise<void> {
    const ended: StaffSessionRecord | null =
      sid === undefined ? null : await this.sessions.revokeBySid(sid, "logout");
    if (ended) {
      await this.audit.record({
        actor: { kind: "staff", id: ended.staffId },
        action: "staff.logout",
        target: { kind: "staff", id: ended.staffId },
        after: { sessionId: ended.id },
        ip: origin.ip,
        userAgent: origin.userAgent,
        requestId: origin.requestId,
      });
    }
  }

  // ------------------------------------------------------------------ helpers

  private async assertNotLocked(lockKey: string): Promise<void> {
    if ((await this.kv.get(lockKey)) !== null) throw this.locked(await this.kv.ttlMs(lockKey));
  }

  private locked(ttlMs?: number | null): DomainError {
    return new DomainError("STAFF_LOCKED", undefined, {
      retryAfterSeconds: Math.ceil((ttlMs ?? STAFF_LOGIN.lockoutMs) / 1000),
    });
  }
}
