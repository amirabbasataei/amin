import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { FastifyReply, FastifyRequest } from "fastify";
import { AuditService } from "../audit/audit.service";
import { Db } from "../platform/db/db";
import { DomainError } from "../platform/errors/domain-error";
import { PUBLIC_META } from "../platform/http/decorators";
import type { RequestPrincipal } from "../platform/idempotency/idempotency.interceptor";
import { PLATFORM_CONFIG, type PlatformConfig } from "../platform/platform.config";
import { clearStaffCookie } from "./staff-cookie";
import { StaffSessionService } from "./staff-session.service";
import {
  ALLOW_PASSWORD_CHANGE_META,
  ANY_STAFF_META,
  PARTIAL_SESSION_META,
  REQUIRE_PERMISSION_META,
  REQUIRE_REAUTH_META,
  type StaffContext,
} from "./staff.decorators";
import { STAFF_SESSION } from "./staff.config";
import type { Permission } from "./permissions";

interface StaffRow {
  id: string;
  login: string;
  full_name: string;
  role_id: string;
  status: string;
  must_change_password: boolean;
  totp_enrolled: boolean;
  permissions: string[];
}

/**
 * Global guard of the admin app: deny by default. A route without `@Public(reason)` needs a live staff
 * session, and then exactly one of:
 *   `@PartialSession(reason)`  a session that has only proved the password (second factor, enrolment);
 *   `@RequirePermission(...)`  a TOTP-verified session whose role holds every listed permission;
 *   `@AnyStaff(reason)`        a TOTP-verified session, no particular permission.
 * A route with none of them is refused, so a forgotten decorator can never expose it.
 *
 * The member and their permissions are read from the database on every request (admin traffic is small),
 * so disabling an account or changing a role bites at once. The guard sets `request.staff` (for
 * `@CurrentStaff()`) and `request.staffId`, which scopes HTTP idempotency keys to `staff:<id>`. Every
 * refusal after the member is known is written to the audit log (actor = staff).
 */
@Injectable()
export class StaffSessionGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(StaffSessionService) private readonly sessions: StaffSessionService,
    @Inject(Db) private readonly db: Db,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig,
  ) {}

  private meta<T>(key: string, context: ExecutionContext): T | undefined {
    return this.reflector.getAllAndOverride<T | undefined>(key, [
      context.getHandler(),
      context.getClass(),
    ]);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.meta<string>(PUBLIC_META, context)) return true;

    const http = context.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();
    void reply.header("cache-control", "no-store");

    const sid = request.cookies[this.config.sessionCookieName];
    if (sid === undefined) throw new DomainError("UNAUTHENTICATED");
    const session = await this.sessions.resolve(sid);
    if (!session) {
      clearStaffCookie(reply, this.config);
      throw new DomainError("UNAUTHENTICATED");
    }

    const row = await this.loadStaff(session.record.staffId);
    if (!row || row.status !== "active") {
      // Disabled or removed since the session began.
      await this.sessions.revokeBySid(sid, "disabled");
      clearStaffCookie(reply, this.config);
      throw new DomainError("UNAUTHENTICATED");
    }

    const staff: StaffContext = {
      staffId: row.id,
      login: row.login,
      fullName: row.full_name,
      roleId: row.role_id,
      permissions: new Set(row.permissions),
      sessionId: session.record.id,
      handle: session.handle,
      verified: session.record.verified,
      mustChangePassword: row.must_change_password,
      totpEnrolled: row.totp_enrolled,
      sessionStartedAt: session.record.createdAt,
    };
    request.staff = staff;
    (request as FastifyRequest & RequestPrincipal).staffId = staff.staffId;

    if (this.meta<string>(PARTIAL_SESSION_META, context)) return true;

    if (!staff.verified) {
      await this.deny(request, staff, "second_factor_required");
      throw new DomainError("TOTP_REQUIRED", undefined, { enrolled: staff.totpEnrolled });
    }
    if (staff.mustChangePassword && !this.meta<boolean>(ALLOW_PASSWORD_CHANGE_META, context)) {
      await this.deny(request, staff, "password_change_required");
      throw new DomainError("PASSWORD_CHANGE_REQUIRED");
    }

    const required = this.meta<Permission[]>(REQUIRE_PERMISSION_META, context);
    if (required) {
      const missing = required.find((p) => !staff.permissions.has(p));
      if (missing) {
        await this.deny(request, staff, "permission_denied", { permission: missing });
        throw new DomainError("FORBIDDEN", undefined, { permission: missing });
      }
    } else if (!this.meta<string>(ANY_STAFF_META, context)) {
      await this.deny(request, staff, "route_without_access_rule");
      throw new DomainError("FORBIDDEN");
    }

    if (this.meta<boolean>(REQUIRE_REAUTH_META, context)) {
      if ((await this.sessions.reauthRemainingMs(staff.handle)) <= 0) {
        await this.deny(request, staff, "reauth_required");
        throw new DomainError("REAUTH_REQUIRED", undefined, {
          windowSeconds: Math.floor(STAFF_SESSION.reauthWindowMs / 1000),
        });
      }
    }
    return true;
  }

  private async loadStaff(id: string): Promise<StaffRow | null> {
    const res = await this.db.query<StaffRow>(
      `SELECT u.id, u.login, u.full_name, u.role_id, u.status, u.must_change_password,
              (u.totp_enrolled_at IS NOT NULL) AS totp_enrolled,
              COALESCE(array_agg(p.permission) FILTER (WHERE p.permission IS NOT NULL), '{}') AS permissions
         FROM staff_users u
         LEFT JOIN staff_role_permissions p ON p.role_id = u.role_id
        WHERE u.id = $1
        GROUP BY u.id`,
      [id],
    );
    return res.rows[0] ?? null;
  }

  private async deny(
    request: FastifyRequest,
    staff: StaffContext,
    reason: string,
    extra: Record<string, unknown> = {},
  ): Promise<void> {
    await this.audit.record({
      actor: { kind: "staff", id: staff.staffId },
      action: "admin.denied",
      target: {
        kind: "route",
        id: `${request.method} ${request.routeOptions.url ?? request.url.split("?", 1)[0]}`,
      },
      after: { reason, role: staff.roleId, ...extra },
      ip: request.ip,
      userAgent: request.headers["user-agent"] ?? null,
      requestId: request.id,
    });
  }
}
