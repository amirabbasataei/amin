import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import { DomainError } from "../errors/domain-error";
import { CSRF_HEADER } from "../http/decorators";
import { PLATFORM_CONFIG, type PlatformConfig } from "../platform.config";

const COOKIE_ID = /^[A-Za-z0-9_-]{43}$/;

/**
 * CSRF defence in depth for cookie-authenticated, state-changing requests:
 *  1. `Origin` (and `Sec-Fetch-Site`) must not point anywhere but the one allowed front-end.
 *  2. An `X-CSRF-Token` header must match the token derived from the caller's CSRF cookie.
 * The token is an HMAC of the cookie value, so no server-side storage is needed. Once sessions exist
 * (Phase 6) the HMAC input becomes the session id and the token rotates with it.
 */
@Injectable()
export class CsrfService {
  constructor(@Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig) {}

  private tokenFor(cookieId: string): string {
    return createHmac("sha256", this.config.env.COOKIE_SECRET)
      .update(`csrf:${this.config.audience}:${cookieId}`)
      .digest("base64url");
  }

  /** Returns the caller's token, minting and setting the cookie on first use. */
  issue(request: FastifyRequest, reply: FastifyReply): string {
    let id = request.cookies[this.config.csrfCookieName];
    if (id === undefined || !COOKIE_ID.test(id)) {
      id = randomBytes(32).toString("base64url");
      void reply.setCookie(this.config.csrfCookieName, id, {
        httpOnly: true,
        sameSite: "strict",
        secure: this.config.cookieSecure,
        path: "/",
      });
    }
    void reply.header("cache-control", "no-store");
    return this.tokenFor(id);
  }

  /** Throws `CSRF_INVALID` unless the request passes both checks. */
  assertValid(request: FastifyRequest): void {
    const origin = request.headers.origin;
    if (origin !== undefined && origin !== this.config.allowedOrigin) this.refuse("origin");
    if (request.headers["sec-fetch-site"] === "cross-site" && origin === undefined) {
      this.refuse("origin");
    }

    const cookieId = request.cookies[this.config.csrfCookieName];
    const header = request.headers[CSRF_HEADER];
    if (cookieId === undefined || !COOKIE_ID.test(cookieId) || typeof header !== "string") {
      this.refuse("token_missing");
      return;
    }
    const expected = Buffer.from(this.tokenFor(cookieId));
    const given = Buffer.from(header);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      this.refuse("token_mismatch");
    }
  }

  private refuse(reason: string): never {
    throw new DomainError("CSRF_INVALID", undefined, { reason });
  }
}
