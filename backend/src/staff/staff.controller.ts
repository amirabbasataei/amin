import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Req,
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { z } from "zod";
import { originOf } from "../identity/http-helpers";
import { Endpoint, Mutation, NoIdempotency } from "../platform/http/decorators";
import { StaffAuthService } from "./staff-auth.service";
import { StaffSessionService } from "./staff-session.service";
import { StaffService, type StaffRow } from "./staff.service";
import {
  AllowPasswordChange,
  AnyStaff,
  CurrentStaff,
  RequirePermission,
  RequireReauth,
  type StaffContext,
} from "./staff.decorators";
import { STAFF_SESSION } from "./staff.config";
import {
  changePasswordBody,
  changeRoleBody,
  createStaffBody,
  meResponse,
  recoveryCodesResponse,
  resetPasswordBody,
  rolesResponse,
  staffListResponse,
  staffParams,
  staffView,
  updateStaffBody,
  type StaffView,
} from "./staff.schemas";

const toView = (r: StaffRow): StaffView => ({
  id: r.id,
  login: r.login,
  fullName: r.full_name,
  roleId: r.role_id,
  status: r.status,
  mustChangePassword: r.must_change_password,
  totpEnrolled: r.totp_enrolled_at !== null,
  createdAt: r.created_at.toISOString(),
});

/** The signed-in member's own account. */
@Controller("admin/me")
export class StaffMeController {
  constructor(
    @Inject(StaffService) private readonly staff: StaffService,
    @Inject(StaffAuthService) private readonly auth: StaffAuthService,
    @Inject(StaffSessionService) private readonly sessions: StaffSessionService,
  ) {}

  @Get()
  @AnyStaff("Every member may read their own profile")
  @AllowPasswordChange()
  @Endpoint({
    summary: "The signed-in staff member",
    tags: ["admin-me"],
    response: { schema: meResponse },
  })
  async me(@CurrentStaff() staff: StaffContext) {
    return {
      id: staff.staffId,
      login: staff.login,
      fullName: staff.fullName,
      roleId: staff.roleId,
      permissions: [...staff.permissions].sort(),
      mustChangePassword: staff.mustChangePassword,
      session: {
        id: staff.sessionId,
        startedAt: new Date(staff.sessionStartedAt).toISOString(),
        absoluteExpiresAt: new Date(
          staff.sessionStartedAt + STAFF_SESSION.absoluteMs,
        ).toISOString(),
        idleTimeoutSeconds: STAFF_SESSION.idleMs / 1000,
        reauthSecondsLeft: Math.ceil((await this.sessions.reauthRemainingMs(staff.handle)) / 1000),
      },
    };
  }

  @Post("password")
  @HttpCode(204)
  @AnyStaff("Every member may change their own password")
  @AllowPasswordChange()
  @NoIdempotency("Carries passwords; the request hash must not be derived from them")
  @Endpoint({
    summary: "Change your own password (ends your other sessions)",
    tags: ["admin-me"],
    body: changePasswordBody,
    response: { status: 204, description: "Password changed" },
  })
  async changePassword(
    @Body() body: z.output<typeof changePasswordBody>,
    @CurrentStaff() staff: StaffContext,
    @Req() req: FastifyRequest,
  ) {
    await this.staff.changeOwnPassword(
      staff,
      body.currentPassword,
      body.newPassword,
      originOf(req),
    );
  }

  @Post("recovery-codes")
  @HttpCode(200)
  @AnyStaff("Every member may replace their own recovery codes")
  @RequireReauth()
  @NoIdempotency("The response carries recovery codes that must never be stored for replay")
  @Endpoint({
    summary: "Replace your recovery codes (the old ones stop working)",
    tags: ["admin-me"],
    response: { description: "Ten new codes, shown once", schema: recoveryCodesResponse },
  })
  async regenerateRecoveryCodes(@CurrentStaff() staff: StaffContext, @Req() req: FastifyRequest) {
    return { recoveryCodes: await this.auth.regenerateRecoveryCodes(staff, originOf(req)) };
  }
}

/** Staff administration: everything here needs `staff.manage` (super_admin). */
@Controller("admin")
export class StaffController {
  constructor(@Inject(StaffService) private readonly staff: StaffService) {}

  @Get("roles")
  @RequirePermission("staff.manage")
  @Endpoint({
    summary: "Roles and their permissions",
    tags: ["admin-staff"],
    response: { schema: rolesResponse },
  })
  async roles() {
    const roles = await this.staff.roles();
    return {
      roles: roles.map((r) => ({
        id: r.id,
        nameFa: r.name_fa,
        nameEn: r.name_en,
        permissions: r.permissions,
      })),
    };
  }

  @Get("staff")
  @RequirePermission("staff.manage")
  @Endpoint({
    summary: "Staff members",
    tags: ["admin-staff"],
    response: { schema: staffListResponse },
  })
  async list() {
    return { staff: (await this.staff.list()).map(toView) };
  }

  @Get("staff/:id")
  @RequirePermission("staff.manage")
  @Endpoint({
    summary: "One staff member",
    tags: ["admin-staff"],
    params: staffParams,
    response: { schema: staffView },
  })
  async get(@Param("id") id: string) {
    return toView(await this.staff.get(id));
  }

  /** Creates a member with a one-time password they must replace at first sign-in. */
  @Post("staff")
  @RequirePermission("staff.manage")
  @NoIdempotency("Carries a password; a duplicate login is refused with 409 instead")
  @Endpoint({
    summary: "Create a staff member",
    tags: ["admin-staff"],
    body: createStaffBody,
    response: { status: 201, description: "Created", schema: staffView },
  })
  async create(
    @Body() body: z.output<typeof createStaffBody>,
    @CurrentStaff() actor: StaffContext,
    @Req() req: FastifyRequest,
  ) {
    return toView(await this.staff.create(body, actor, originOf(req)));
  }

  @Patch("staff/:id")
  @RequirePermission("staff.manage")
  @Mutation()
  @Endpoint({
    summary: "Rename or disable/enable a staff member (disabling ends their sessions)",
    tags: ["admin-staff"],
    params: staffParams,
    body: updateStaffBody,
    response: { schema: staffView },
  })
  @HttpCode(200)
  async update(
    @Param("id") id: string,
    @Body() body: z.output<typeof updateStaffBody>,
    @CurrentStaff() actor: StaffContext,
    @Req() req: FastifyRequest,
  ) {
    return toView(await this.staff.update(id, body, actor, originOf(req)));
  }

  /** Super admins only, never your own, never the last super admin; needs a fresh re-auth. Audited. */
  @Put("staff/:id/role")
  @RequirePermission("staff.manage")
  @RequireReauth()
  @Mutation()
  @HttpCode(200)
  @Endpoint({
    summary: "Change a staff member's role (super admin only)",
    tags: ["admin-staff"],
    params: staffParams,
    body: changeRoleBody,
    response: { schema: staffView },
  })
  async changeRole(
    @Param("id") id: string,
    @Body() body: z.output<typeof changeRoleBody>,
    @CurrentStaff() actor: StaffContext,
    @Req() req: FastifyRequest,
  ) {
    return toView(await this.staff.changeRole(id, body.roleId, actor, originOf(req)));
  }

  @Post("staff/:id/reset-password")
  @RequirePermission("staff.manage")
  @RequireReauth()
  @HttpCode(204)
  @NoIdempotency("Carries a password; the request hash must not be derived from it")
  @Endpoint({
    summary: "Set a one-time password for a member (ends their sessions)",
    tags: ["admin-staff"],
    params: staffParams,
    body: resetPasswordBody,
    response: { status: 204, description: "Password reset" },
  })
  async resetPassword(
    @Param("id") id: string,
    @Body() body: z.output<typeof resetPasswordBody>,
    @CurrentStaff() actor: StaffContext,
    @Req() req: FastifyRequest,
  ) {
    await this.staff.resetPassword(id, body.newPassword, actor, originOf(req));
  }

  @Post("staff/:id/reset-totp")
  @RequirePermission("staff.manage")
  @RequireReauth()
  @HttpCode(204)
  @NoIdempotency("Resetting twice has the same effect as once")
  @Endpoint({
    summary: "Remove a member's authenticator and recovery codes (they enrol again at sign-in)",
    tags: ["admin-staff"],
    params: staffParams,
    response: { status: 204, description: "Authenticator reset" },
  })
  async resetTotp(
    @Param("id") id: string,
    @CurrentStaff() actor: StaffContext,
    @Req() req: FastifyRequest,
  ) {
    await this.staff.resetTotp(id, actor, originOf(req));
  }
}
