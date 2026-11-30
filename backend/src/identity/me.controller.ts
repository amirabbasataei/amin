import { Controller, Delete, Get, HttpCode, Inject, Param, Req, Res } from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import { DomainError } from "../platform/errors/domain-error";
import { Endpoint, NoIdempotency } from "../platform/http/decorators";
import { PLATFORM_CONFIG, type PlatformConfig } from "../platform/platform.config";
import { CurrentUser, type AuthContext } from "./current-user";
import { originOf, toUserView } from "./http-helpers";
import { sessionParams, sessionsResponse, userView } from "./identity.schemas";
import { IdentityService } from "./identity.service";
import { clearSessionCookie } from "./session-cookie";
import { SessionService } from "./session.service";

@Controller("me")
export class MeController {
  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig,
  ) {}

  /** A10: the client's only way to know whether it is signed in (401 means go to the login page). */
  @Get()
  @Endpoint({
    summary: "The signed-in customer",
    tags: ["me"],
    response: { schema: userView },
  })
  async me(@CurrentUser() user: AuthContext) {
    const row = await this.identity.findById(user.userId);
    if (!row) throw new DomainError("UNAUTHENTICATED");
    return toUserView(row);
  }

  @Get("sessions")
  @Endpoint({
    summary: "Devices signed in to this account",
    tags: ["me"],
    response: { schema: sessionsResponse },
  })
  async listSessions(@CurrentUser() user: AuthContext) {
    const live = await this.sessions.list(user.userId);
    return {
      sessions: live.map(({ record }) => ({
        id: record.id,
        current: record.id === user.sessionId,
        createdAt: new Date(record.createdAt).toISOString(),
        userAgent: record.userAgent,
        ipHint: record.ipHint,
      })),
    };
  }

  @Delete("sessions/:id")
  @HttpCode(204)
  @NoIdempotency("Ending a session twice has the same effect as once")
  @Endpoint({
    summary: "Sign a device out",
    tags: ["me"],
    params: sessionParams,
    response: { status: 204, description: "Session ended" },
  })
  async revokeSession(
    @CurrentUser() user: AuthContext,
    @Param("id") id: string,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    // Only the caller's own sessions are searched, so another user's id is simply "not found".
    const ended = await this.sessions.revokeById(user.userId, id);
    if (!ended) throw new DomainError("NOT_FOUND");
    if (id === user.sessionId) clearSessionCookie(reply, this.config);
    await this.identity.auditAuth("auth.session_revoked", user.userId, originOf(req), {
      kind: "session",
      id,
    });
  }
}
