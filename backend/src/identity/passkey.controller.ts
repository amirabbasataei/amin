import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { CsrfService } from "../platform/csrf/csrf.service";
import { DomainError } from "../platform/errors/domain-error";
import { Endpoint, Mutation, NoIdempotency, Public } from "../platform/http/decorators";
import { PLATFORM_CONFIG, type PlatformConfig } from "../platform/platform.config";
import { CurrentUser, type AuthContext } from "./current-user";
import { originOf, toUserView } from "./http-helpers";
import {
  challengeOptions,
  passkeyLoginBody,
  passkeyParams,
  passkeyRegisterBody,
  passkeysResponse,
  passkeyView,
  verifyResponse,
} from "./identity.schemas";
import { IdentityService } from "./identity.service";
import { PasskeyService } from "./passkey.service";
import { setSessionCookie } from "./session-cookie";
import { SessionService } from "./session.service";
import { RequireStepUp } from "./step-up";

/** Sign in with a passkey (A7). Public: the passkey is the first factor. */
@Controller("auth/passkey/login")
export class PasskeyLoginController {
  constructor(
    @Inject(PasskeyService) private readonly passkeys: PasskeyService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(CsrfService) private readonly csrf: CsrfService,
    @Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig,
  ) {}

  @Post("options")
  @HttpCode(200)
  @Public("Signing in")
  @NoIdempotency("A challenge is single use; a replay would hand back one that is already spent")
  @Endpoint({
    summary: "Start a passkey sign-in: a server-made challenge",
    tags: ["auth"],
    response: { description: "Options for `startAuthentication`", schema: challengeOptions },
  })
  options(@Req() req: FastifyRequest) {
    return this.passkeys.loginOptions(req.ip);
  }

  /** Checks the signature on the server, then starts the same kind of session an OTP sign-in does. */
  @Post("verify")
  @HttpCode(200)
  @Public("Signing in")
  @NoIdempotency("The challenge is single use, and a replay could not carry the cookie")
  @Endpoint({
    summary: "Finish a passkey sign-in",
    tags: ["auth"],
    body: passkeyLoginBody,
    response: { description: "Signed in; the session cookie is set", schema: verifyResponse },
  })
  async verify(
    @Body() body: z.output<typeof passkeyLoginBody>,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { userId } = await this.passkeys.verifyLogin(
      {
        challengeId: body.challengeId,
        credential: body.credential as unknown as AuthenticationResponseJSON,
      },
      req.ip,
    );
    const user = await this.identity.findById(userId);
    if (!user) throw new DomainError("PASSKEY_INVALID");
    if (user.status !== "active") throw new DomainError("ACCOUNT_SUSPENDED");
    const ownerId = await this.identity.ownerIdOf(user.id);

    const origin = originOf(req);
    const previous = req.cookies[this.config.sessionCookieName];
    if (previous !== undefined) await this.sessions.revokeBySid(previous);
    const { sid } = await this.sessions.create({ userId: user.id, ownerId }, origin);
    setSessionCookie(reply, this.config, sid);
    void reply.header("cache-control", "no-store");
    await this.identity.auditAuth("auth.login_passkey", user.id, origin);

    return { user: toUserView(user), csrfToken: this.csrf.tokenForSession(req, sid) };
  }
}

/** The customer's own passkeys (A8). Anything that adds or removes one needs a fresh step-up. */
@Controller("me/passkeys")
export class MePasskeysController {
  constructor(
    @Inject(PasskeyService) private readonly passkeys: PasskeyService,
    @Inject(IdentityService) private readonly identity: IdentityService,
  ) {}

  // Listing is not behind a step-up: it shows names and dates, never key material, and the settings
  // page needs it to know whether a passkey exists. Changing the list is what the step-up guards.
  @Get()
  @Endpoint({
    summary: "The signed-in customer's passkeys",
    tags: ["me"],
    response: { schema: passkeysResponse },
  })
  async list(@CurrentUser() user: AuthContext) {
    return { passkeys: await this.passkeys.list(user.userId) };
  }

  @Post("options")
  @HttpCode(200)
  @RequireStepUp("passkey")
  @NoIdempotency("A challenge is single use; a replay would hand back one that is already spent")
  @Endpoint({
    summary: "Start registering a passkey: a server-made challenge",
    tags: ["me"],
    response: { description: "Options for `startRegistration`", schema: challengeOptions },
  })
  async options(@CurrentUser() auth: AuthContext) {
    return this.passkeys.registrationOptions(await this.mustFindUser(auth.userId));
  }

  @Post()
  @HttpCode(201)
  @RequireStepUp("passkey")
  @Mutation()
  @Endpoint({
    summary: "Finish registering a passkey (the server verifies the attestation)",
    tags: ["me"],
    body: passkeyRegisterBody,
    response: { status: 201, description: "Registered", schema: passkeyView },
  })
  async register(
    @CurrentUser() auth: AuthContext,
    @Body() body: z.output<typeof passkeyRegisterBody>,
    @Req() req: FastifyRequest,
  ) {
    return this.passkeys.register(
      await this.mustFindUser(auth.userId),
      {
        challengeId: body.challengeId,
        credential: body.credential as unknown as RegistrationResponseJSON,
        ...(body.name ? { name: body.name } : {}),
      },
      originOf(req),
    );
  }

  @Delete(":id")
  @HttpCode(204)
  @RequireStepUp("passkey")
  @Mutation()
  @Endpoint({
    summary: "Remove a passkey",
    tags: ["me"],
    params: passkeyParams,
    response: { status: 204, description: "Removed" },
  })
  async remove(
    @CurrentUser() auth: AuthContext,
    @Param("id") id: string,
    @Req() req: FastifyRequest,
  ) {
    await this.passkeys.revoke(auth.userId, id, originOf(req));
  }

  private async mustFindUser(userId: string) {
    const user = await this.identity.findById(userId);
    if (!user) throw new DomainError("UNAUTHENTICATED");
    return user;
  }
}
