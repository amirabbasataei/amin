import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { FastifyReply, FastifyRequest } from "fastify";
import { DomainError } from "../platform/errors/domain-error";
import { PUBLIC_META, STEP_UP_META } from "../platform/http/decorators";
import type { StepUpPurpose } from "./identity.config";
import { StepUpService } from "./step-up";
import type { RequestPrincipal } from "../platform/idempotency/idempotency.interceptor";
import { PLATFORM_CONFIG, type PlatformConfig } from "../platform/platform.config";
import { SessionService } from "./session.service";
import { clearSessionCookie } from "./session-cookie";

/**
 * Global guard of the public app: deny by default. A route without `@Public(reason)` needs a live
 * session; the guard then sets `request.auth` (for `@CurrentUser()`) and `request.ownerId`, which scopes
 * the HTTP idempotency key to `owner:<id>`. A cookie that names no live session is cleared.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(StepUpService) private readonly stepUp: StepUpService,
    @Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<string | undefined>(PUBLIC_META, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const http = context.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();
    // Personal data must not sit in a shared or browser cache.
    void reply.header("cache-control", "no-store");

    const sid = request.cookies[this.config.sessionCookieName];
    if (sid === undefined) throw new DomainError("UNAUTHENTICATED");

    const session = await this.sessions.resolve(sid);
    if (!session) {
      clearSessionCookie(reply, this.config);
      throw new DomainError("UNAUTHENTICATED");
    }

    const { record } = session;
    request.auth = { userId: record.userId, ownerId: record.ownerId, sessionId: record.id };
    (request as FastifyRequest & RequestPrincipal).ownerId = record.ownerId;

    const purpose = this.reflector.getAllAndOverride<StepUpPurpose | undefined>(STEP_UP_META, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (purpose) await this.stepUp.require(request.auth, purpose);
    return true;
  }
}
