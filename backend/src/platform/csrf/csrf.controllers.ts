import { Controller, Get, Inject, Req, Res } from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { Endpoint, Public } from "../http/decorators";
import { CsrfService } from "./csrf.service";

export const csrfResponse = z.object({ csrfToken: z.string() });

/** `GET /csrf` on the public listener. Send the token back as `X-CSRF-Token` on every non-GET request. */
@Controller("csrf")
@Public("Needed before sign-in, and again after sign-in or sign-out changes the session")
export class PublicCsrfController {
  constructor(@Inject(CsrfService) private readonly csrf: CsrfService) {}

  @Get()
  @Endpoint({
    summary: "Issue a CSRF token",
    tags: ["platform"],
    response: { schema: csrfResponse },
  })
  get(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return { csrfToken: this.csrf.issue(req, reply) };
  }
}

/** `GET /admin/csrf` on the admin listener (its own cookie and token). */
@Controller("admin/csrf")
@Public("Needed before sign-in, and again after sign-in or sign-out changes the session")
export class AdminCsrfController {
  constructor(@Inject(CsrfService) private readonly csrf: CsrfService) {}

  @Get()
  @Endpoint({
    summary: "Issue a CSRF token",
    tags: ["platform"],
    response: { schema: csrfResponse },
  })
  get(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return { csrfToken: this.csrf.issue(req, reply) };
  }
}
