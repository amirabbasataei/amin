import { createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { DomainError } from "../platform/errors/domain-error";

/** Who is calling, as established by `SessionGuard`. Never read these from the request body. */
export interface AuthContext {
  userId: string;
  /** `owners.id` of the user: every customer resource is filtered by it. */
  ownerId: string;
  /** Public id of the current session (as in `GET /me/sessions`). */
  sessionId: string;
}

declare module "fastify" {
  interface FastifyRequest {
    auth?: AuthContext;
  }
}

/** The signed-in customer. Use it on routes that are not `@Public()`; it throws `UNAUTHENTICATED` otherwise. */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const auth = ctx.switchToHttp().getRequest<FastifyRequest>().auth;
  if (!auth) throw new DomainError("UNAUTHENTICATED");
  return auth;
});
