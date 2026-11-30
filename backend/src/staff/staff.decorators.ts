import { createParamDecorator, type ExecutionContext, SetMetadata } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { DomainError } from "../platform/errors/domain-error";
import type { Permission } from "./permissions";

export const REQUIRE_PERMISSION_META = "amin:staff:permissions";
export const ANY_STAFF_META = "amin:staff:any";
export const PARTIAL_SESSION_META = "amin:staff:partial";
export const REQUIRE_REAUTH_META = "amin:staff:reauth";
export const ALLOW_PASSWORD_CHANGE_META = "amin:staff:allow-password-change";

/**
 * The route needs a TOTP-verified staff session whose role holds ALL the listed permissions. The roles
 * and their permissions are rows (`staff_role_permissions`), read afresh on every request, so a role
 * change or a disabled account takes effect immediately.
 */
export const RequirePermission = (...permissions: [Permission, ...Permission[]]) =>
  SetMetadata(REQUIRE_PERMISSION_META, permissions);

/**
 * The route needs a verified staff session but no particular permission (`GET /admin/me`). The reason
 * is mandatory: a route with neither this nor `@RequirePermission()` is refused, so forgetting to
 * choose is a 403, not an open door.
 */
export const AnyStaff = (reason: string) => SetMetadata(ANY_STAFF_META, reason);

/** The route is for a session that has only proved the password (finishing TOTP or enrolment). */
export const PartialSession = (reason: string) => SetMetadata(PARTIAL_SESSION_META, reason);

/** A sensitive action: needs a second-factor confirmation (`POST /admin/auth/reauth`) from the last few minutes. */
export const RequireReauth = () => SetMetadata(REQUIRE_REAUTH_META, true);

/** Usable while the member must still replace the password someone else chose. */
export const AllowPasswordChange = () => SetMetadata(ALLOW_PASSWORD_CHANGE_META, true);

/** Who is calling, as established by `StaffSessionGuard`. Never read these from the request body. */
export interface StaffContext {
  staffId: string;
  login: string;
  fullName: string;
  roleId: string;
  permissions: ReadonlySet<string>;
  /** Public session id (`staff_sessions.id`). */
  sessionId: string;
  /** Index key of the session in the key-value store. */
  handle: string;
  /** False while the session has only proved the password. */
  verified: boolean;
  mustChangePassword: boolean;
  totpEnrolled: boolean;
  sessionStartedAt: number;
}

declare module "fastify" {
  interface FastifyRequest {
    staff?: StaffContext;
  }
}

/** The signed-in staff member. Throws `UNAUTHENTICATED` on a route the guard let through without one. */
export const CurrentStaff = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const staff = ctx.switchToHttp().getRequest<FastifyRequest>().staff;
  if (!staff) throw new DomainError("UNAUTHENTICATED");
  return staff;
});
