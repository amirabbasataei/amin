import { Body, Controller, HttpCode, Inject, Post, Req } from "@nestjs/common";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import type { FastifyRequest } from "fastify";
import type { z } from "zod";
import { DomainError } from "../platform/errors/domain-error";
import { Endpoint, Mutation, NoIdempotency } from "../platform/http/decorators";
import { CurrentUser, type AuthContext } from "./current-user";
import { originOf } from "./http-helpers";
import {
  challengeOptions,
  otpRequestResponse,
  stepUpGranted,
  stepUpOtpBody,
  stepUpOtpRequestBody,
  stepUpPasskeyBody,
  stepUpPasskeyOptionsBody,
} from "./identity.schemas";
import { IdentityService } from "./identity.service";
import { OtpService } from "./otp.service";
import { PasskeyService } from "./passkey.service";
import { StepUpService, type StepUpMethod } from "./step-up";
import type { StepUpPurpose } from "./identity.config";

/**
 * Step-up: prove again, right now, that the person at the keyboard is the account's owner, before a
 * sensitive action. A route marked `@RequireStepUp(purpose)` answers `401 STEP_UP_REQUIRED` until one of
 * these succeeds for that purpose; the grant then lasts 5 minutes and covers that purpose only.
 * All of it needs a signed-in session: a step-up is never a way to sign in.
 */
@Controller("auth/step-up")
export class StepUpController {
  constructor(
    @Inject(StepUpService) private readonly stepUp: StepUpService,
    @Inject(OtpService) private readonly otp: OtpService,
    @Inject(PasskeyService) private readonly passkeys: PasskeyService,
    @Inject(IdentityService) private readonly identity: IdentityService,
  ) {}

  /** Texts a code to the number on the account (never to a number the caller supplies). */
  @Post("otp/request")
  @HttpCode(202)
  @Mutation()
  @Endpoint({
    summary: "Send a one-time code to the account's own number for a step-up",
    tags: ["auth"],
    body: stepUpOtpRequestBody,
    response: { status: 202, description: "Code sent", schema: otpRequestResponse },
  })
  async requestOtp(
    @CurrentUser() auth: AuthContext,
    @Body() _body: z.output<typeof stepUpOtpRequestBody>,
    @Req() req: FastifyRequest,
  ) {
    const user = await this.identity.findById(auth.userId);
    if (!user) throw new DomainError("UNAUTHENTICATED");
    return this.otp.request(user.phone_e164, req.ip);
  }

  @Post("otp")
  @HttpCode(200)
  @NoIdempotency("The code is single use; a replay would look like a check that did not happen")
  @Endpoint({
    summary: "Check the one-time code and open the step-up window",
    tags: ["auth"],
    body: stepUpOtpBody,
    response: { description: "Step-up granted", schema: stepUpGranted },
  })
  async verifyOtp(
    @CurrentUser() auth: AuthContext,
    @Body() body: z.output<typeof stepUpOtpBody>,
    @Req() req: FastifyRequest,
  ) {
    const user = await this.identity.findById(auth.userId);
    if (!user) throw new DomainError("UNAUTHENTICATED");
    await this.otp.verify(user.phone_e164, body.code, req.ip);
    return this.grant(auth, body.purpose, "otp", req);
  }

  @Post("passkey/options")
  @HttpCode(200)
  @NoIdempotency("A challenge is single use; a replay would hand back one that is already spent")
  @Endpoint({
    summary: "Start a passkey step-up: a server-made challenge for the account's passkeys",
    tags: ["auth"],
    body: stepUpPasskeyOptionsBody,
    response: { description: "Options for `startAuthentication`", schema: challengeOptions },
  })
  passkeyOptions(
    @CurrentUser() auth: AuthContext,
    @Body() _body: z.output<typeof stepUpPasskeyOptionsBody>,
  ) {
    return this.passkeys.stepUpOptions(auth);
  }

  @Post("passkey")
  @HttpCode(200)
  @NoIdempotency(
    "The challenge is single use; a replay would look like a check that did not happen",
  )
  @Endpoint({
    summary: "Check the passkey on the server and open the step-up window",
    tags: ["auth"],
    body: stepUpPasskeyBody,
    response: { description: "Step-up granted", schema: stepUpGranted },
  })
  async verifyPasskey(
    @CurrentUser() auth: AuthContext,
    @Body() body: z.output<typeof stepUpPasskeyBody>,
    @Req() req: FastifyRequest,
  ) {
    await this.passkeys.verifyStepUp(auth, {
      challengeId: body.challengeId,
      credential: body.credential as unknown as AuthenticationResponseJSON,
    });
    return this.grant(auth, body.purpose, "passkey", req);
  }

  private async grant(
    auth: AuthContext,
    purpose: StepUpPurpose,
    method: StepUpMethod,
    req: FastifyRequest,
  ) {
    const until = await this.stepUp.grant(auth.sessionId, purpose, method);
    await this.identity.auditAuth("auth.step_up", auth.userId, originOf(req), undefined, {
      purpose,
      method,
    });
    return { purpose, validUntil: until.toISOString() };
  }
}
