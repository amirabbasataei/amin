import { timingSafeEqual } from "node:crypto";
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { z } from "zod";
import { CurrentUser, type AuthContext } from "../identity/current-user";
import { originOf } from "../identity/http-helpers";
import { DomainError } from "../platform/errors/domain-error";
import { Endpoint, Mutation, NoIdempotency, Public, SkipCsrf } from "../platform/http/decorators";
import { PLATFORM_CONFIG, type PlatformConfig } from "../platform/platform.config";
import {
  identityBody,
  identityResponse,
  kycStartParams,
  kycStartResponse,
  kycStatusResponse,
  kycWebhookBody,
  kycWebhookResponse,
  limitsResponse,
} from "./kyc.schemas";
import { KycService } from "./kyc.service";

@Controller("kyc")
export class KycController {
  constructor(@Inject(KycService) private readonly kyc: KycService) {}

  @Get()
  @Endpoint({
    summary: "KYC level, identity state and verification cases",
    tags: ["kyc"],
    response: { schema: kycStatusResponse },
  })
  status(@CurrentUser() user: AuthContext) {
    return this.kyc.status(user.userId);
  }

  /** Level 1: national ID + birth date, checked against Shahkar (mobile) and the civil registry (name). */
  @Post("identity")
  @HttpCode(200)
  @Mutation()
  @Endpoint({
    summary: "Verify the national ID (KYC level 1)",
    tags: ["kyc"],
    body: identityBody,
    response: { description: "Level 1 reached", schema: identityResponse },
  })
  identity(
    @CurrentUser() user: AuthContext,
    @Body() body: z.output<typeof identityBody>,
    @Req() req: FastifyRequest,
  ) {
    return this.kyc.verifyIdentity(user.userId, body, originOf(req));
  }

  /** Levels 2 and 3 are provider cases: this opens one, the provider decides it later. */
  @Post(":level/start")
  @HttpCode(201)
  @Mutation()
  @Endpoint({
    summary: "Start the verification for KYC level 2 or 3",
    tags: ["kyc"],
    params: kycStartParams,
    response: { status: 201, description: "A pending case", schema: kycStartResponse },
  })
  async start(
    @CurrentUser() user: AuthContext,
    @Param("level") level: string,
    @Req() req: FastifyRequest,
  ) {
    const caseView = await this.kyc.startCase(user.userId, level === "3" ? 3 : 2, originOf(req));
    return { case: caseView };
  }
}

/** The customer's limits for their level, from the versioned `kyc_limits` table (never from the client). */
@Controller("me")
export class LimitsController {
  constructor(@Inject(KycService) private readonly kyc: KycService) {}

  @Get("limits")
  @Endpoint({
    summary: "Transaction limits for the signed-in customer's KYC level",
    tags: ["me"],
    response: { schema: limitsResponse },
  })
  limits(@CurrentUser() user: AuthContext) {
    return this.kyc.limits(user.userId);
  }
}

/**
 * The provider's "a case changed" call. It carries no session and no CSRF token, so the shared secret
 * is the only door: unset means the route does not exist. Even with the right secret the body is only a
 * pointer: the decision is read back from the provider.
 */
@Controller("webhooks")
export class KycWebhookController {
  constructor(
    @Inject(KycService) private readonly kyc: KycService,
    @Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig,
  ) {}

  @Post("kyc")
  @HttpCode(200)
  @Public("Called by the KYC provider; authenticated by a shared secret")
  @SkipCsrf("Server-to-server webhook with no cookies")
  @NoIdempotency("A repeated notification only triggers another status check")
  @Endpoint({
    summary: "KYC provider webhook: a case may have changed",
    tags: ["kyc"],
    body: kycWebhookBody,
    response: { schema: kycWebhookResponse },
  })
  async webhook(@Body() body: z.output<typeof kycWebhookBody>, @Req() req: FastifyRequest) {
    const expected = this.config.env.KYC_WEBHOOK_SECRET;
    if (!expected) throw new DomainError("NOT_FOUND");
    const given = req.headers["x-webhook-secret"];
    const a = Buffer.from(typeof given === "string" ? given : "");
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new DomainError("FORBIDDEN");
    // Unknown references get the same answer as known ones.
    await this.kyc.refreshByProviderRef(body.providerRef);
    return { ok: true as const };
  }
}
