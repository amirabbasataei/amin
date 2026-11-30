import { Body, Controller, HttpCode, Inject, Post, Req, Res } from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { DomainError } from "../platform/errors/domain-error";
import { CsrfService } from "../platform/csrf/csrf.service";
import { Endpoint, Mutation, NoIdempotency, Public } from "../platform/http/decorators";
import { PLATFORM_CONFIG, type PlatformConfig } from "../platform/platform.config";
import { IdentityService } from "./identity.service";
import {
  legacyLinkBody,
  otpRequestBody,
  otpRequestResponse,
  otpVerifyBody,
  verifyResponse,
} from "./identity.schemas";
import { OtpService } from "./otp.service";
import { clearSessionCookie, setSessionCookie } from "./session-cookie";
import { SessionService } from "./session.service";
import { originOf, toUserView } from "./http-helpers";

@Controller("auth")
export class AuthController {
  constructor(
    @Inject(OtpService) private readonly otp: OtpService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(CsrfService) private readonly csrf: CsrfService,
    @Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig,
  ) {}

  /** A4: validate the number, rate-limit, send a code. Answers the same for known and unknown numbers. */
  @Post("otp/request")
  @HttpCode(202)
  @Public("Signing in starts here")
  @Mutation()
  @Endpoint({
    summary: "Send a one-time code to a mobile number",
    tags: ["auth"],
    body: otpRequestBody,
    response: { status: 202, description: "Code sent", schema: otpRequestResponse },
  })
  requestOtp(@Body() body: z.output<typeof otpRequestBody>, @Req() req: FastifyRequest) {
    return this.otp.request(body.phone, req.ip);
  }

  /**
   * A2/A5: check the code (5 guesses, then a lockout), create the user on first sign-in and start a
   * session. A session cookie on the request is ended first (session-id rotation).
   *
   * Not idempotent on purpose: the code is single use, so replaying a stored body without its cookie
   * would look like a sign-in that did not happen.
   */
  @Post("otp/verify")
  @HttpCode(200)
  @Public("Signing in")
  @NoIdempotency(
    "The code is single use; a repeat is refused, and a replay could not carry the cookie",
  )
  @Endpoint({
    summary: "Verify a one-time code and sign in",
    tags: ["auth"],
    body: otpVerifyBody,
    response: { description: "Signed in; the session cookie is set", schema: verifyResponse },
  })
  async verifyOtp(
    @Body() body: z.output<typeof otpVerifyBody>,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    await this.otp.verify(body.phone, body.code, req.ip);

    const origin = originOf(req);
    const { user, ownerId } = await this.identity.findOrCreateByPhone(body.phone, origin);
    if (user.status !== "active") throw new DomainError("ACCOUNT_SUSPENDED");

    const previous = req.cookies[this.config.sessionCookieName];
    if (previous !== undefined) await this.sessions.revokeBySid(previous);

    const { sid } = await this.sessions.create({ userId: user.id, ownerId }, origin);
    setSessionCookie(reply, this.config, sid);
    void reply.header("cache-control", "no-store");
    await this.identity.auditAuth("auth.login", user.id, origin);

    return { user: toUserView(user), csrfToken: this.csrf.tokenForSession(req, sid) };
  }

  /** A3: end the session server-side and clear the cookie. Safe to call without one. */
  @Post("logout")
  @HttpCode(204)
  @Public("Must work with an expired session, so the client can always sign out")
  @NoIdempotency("Logging out twice has the same effect as once")
  @Endpoint({
    summary: "End the session",
    tags: ["auth"],
    response: { status: 204, description: "Session ended" },
  })
  async logout(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const sid = req.cookies[this.config.sessionCookieName];
    const ended = sid === undefined ? null : await this.sessions.revokeBySid(sid);
    clearSessionCookie(reply, this.config);
    void reply.header("cache-control", "no-store");
    if (ended) await this.identity.auditAuth("auth.logout", ended.userId, originOf(req));
  }

  /**
   * A6: link an old Amian account. Not built until Phase 28. When it is, it must prove ownership of
   * the number linked to the legacy account (a one-time code to it); a phone number typed into the
   * form is not proof, which is what the demo got wrong.
   */
  @Post("legacy-link")
  @Public("Linking happens before the customer has a session")
  @Mutation()
  @Endpoint({
    summary: "Link a legacy Amian account (not implemented until Phase 28)",
    tags: ["auth"],
    body: legacyLinkBody,
  })
  legacyLink() {
    throw new DomainError("NOT_IMPLEMENTED");
  }
}
