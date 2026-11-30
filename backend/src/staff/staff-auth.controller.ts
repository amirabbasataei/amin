import { Body, Controller, HttpCode, Inject, Post, Req, Res } from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { originOf } from "../identity/http-helpers";
import { CsrfService } from "../platform/csrf/csrf.service";
import { DomainError } from "../platform/errors/domain-error";
import { Endpoint, NoIdempotency, Public } from "../platform/http/decorators";
import { PLATFORM_CONFIG, type PlatformConfig } from "../platform/platform.config";
import { StaffAuthService } from "./staff-auth.service";
import { clearStaffCookie, setStaffCookie } from "./staff-cookie";
import {
  AnyStaff,
  AllowPasswordChange,
  CurrentStaff,
  PartialSession,
  type StaffContext,
} from "./staff.decorators";
import {
  codeBody,
  enrollConfirmResponse,
  enrollResponse,
  loginBody,
  loginResponse,
  totpResponse,
} from "./staff.schemas";

@Controller("admin/auth")
export class StaffAuthController {
  constructor(
    @Inject(StaffAuthService) private readonly auth: StaffAuthService,
    @Inject(CsrfService) private readonly csrf: CsrfService,
    @Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig,
  ) {}

  private sidOf(req: FastifyRequest): string {
    const sid = req.cookies[this.config.sessionCookieName];
    if (sid === undefined) throw new DomainError("UNAUTHENTICATED");
    return sid;
  }

  /** Step 1: the password. Answers with the next step; the session is partial until the second factor passes. */
  @Post("login")
  @HttpCode(200)
  @Public("Signing in")
  @NoIdempotency("Carries a password; a replay could not carry the cookie")
  @Endpoint({
    summary: "Check the password and start a partial session",
    tags: ["admin-auth"],
    body: loginBody,
    response: {
      description: "Password accepted; finish with /admin/auth/totp or /admin/auth/enroll",
      schema: loginResponse,
    },
  })
  async login(
    @Body() body: z.output<typeof loginBody>,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const previous = req.cookies[this.config.sessionCookieName];
    const result = await this.auth.login(body.login, body.password, originOf(req), previous);
    setStaffCookie(reply, this.config, result.sid);
    void reply.header("cache-control", "no-store");
    return {
      next: result.next,
      mustChangePassword: result.mustChangePassword,
      csrfToken: this.csrf.tokenForSession(req, result.sid),
    };
  }

  /** Step 2: an authenticator code or a recovery code. The cookie value changes; so does the CSRF token. */
  @Post("totp")
  @HttpCode(200)
  @PartialSession("Finishes the sign-in that the password started")
  @NoIdempotency("A code is single use; a replayed body could not carry the cookie")
  @Endpoint({
    summary: "Verify the authenticator or a recovery code and open the session",
    tags: ["admin-auth"],
    body: codeBody,
    response: { description: "Signed in; the session cookie was replaced", schema: totpResponse },
  })
  async totp(
    @Body() body: z.output<typeof codeBody>,
    @CurrentStaff() staff: StaffContext,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const done = await this.auth.completeLogin(staff, body.code, originOf(req), this.sidOf(req));
    setStaffCookie(reply, this.config, done.sid);
    return {
      mustChangePassword: staff.mustChangePassword,
      recoveryCodesLeft: done.recoveryCodesLeft,
      csrfToken: this.csrf.tokenForSession(req, done.sid),
    };
  }

  /** First sign-in of a member without an authenticator: a secret to scan or type into the app. */
  @Post("enroll")
  @HttpCode(200)
  @PartialSession("Enrolment happens before the first verified session")
  @NoIdempotency("Creates a fresh secret on every call")
  @Endpoint({
    summary: "Start authenticator enrolment",
    tags: ["admin-auth"],
    response: { description: "A new secret (shown once)", schema: enrollResponse },
  })
  enroll(@CurrentStaff() staff: StaffContext, @Res({ passthrough: true }) reply: FastifyReply) {
    void reply.header("cache-control", "no-store");
    return this.auth.beginEnrollment(staff);
  }

  @Post("enroll/confirm")
  @HttpCode(200)
  @PartialSession("Enrolment happens before the first verified session")
  @NoIdempotency("The response carries recovery codes that must never be stored for replay")
  @Endpoint({
    summary: "Confirm the authenticator with a code; returns the recovery codes once",
    tags: ["admin-auth"],
    body: codeBody,
    response: { description: "Enrolled and signed in", schema: enrollConfirmResponse },
  })
  async confirmEnroll(
    @Body() body: z.output<typeof codeBody>,
    @CurrentStaff() staff: StaffContext,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const done = await this.auth.confirmEnrollment(
      staff,
      body.code,
      originOf(req),
      this.sidOf(req),
    );
    setStaffCookie(reply, this.config, done.sid);
    void reply.header("cache-control", "no-store");
    return {
      recoveryCodes: done.recoveryCodes,
      mustChangePassword: staff.mustChangePassword,
      csrfToken: this.csrf.tokenForSession(req, done.sid),
    };
  }

  /** Opens the re-auth window that sensitive actions require (`@RequireReauth()`). */
  @Post("reauth")
  @HttpCode(204)
  @AnyStaff("Any signed-in member may confirm themselves")
  @AllowPasswordChange()
  @NoIdempotency("A code is single use")
  @Endpoint({
    summary: "Confirm with a fresh authenticator or recovery code before a sensitive action",
    tags: ["admin-auth"],
    body: codeBody,
    response: { status: 204, description: "Re-authenticated for a few minutes" },
  })
  async reauth(
    @Body() body: z.output<typeof codeBody>,
    @CurrentStaff() staff: StaffContext,
    @Req() req: FastifyRequest,
  ) {
    await this.auth.reauthenticate(staff, body.code, originOf(req));
  }

  @Post("logout")
  @HttpCode(204)
  @Public("Must work with an expired session, so the front-end can always sign out")
  @NoIdempotency("Logging out twice has the same effect as once")
  @Endpoint({
    summary: "End the session",
    tags: ["admin-auth"],
    response: { status: 204, description: "Session ended" },
  })
  async logout(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    await this.auth.logout(req.cookies[this.config.sessionCookieName], originOf(req));
    clearStaffCookie(reply, this.config);
    void reply.header("cache-control", "no-store");
  }
}
