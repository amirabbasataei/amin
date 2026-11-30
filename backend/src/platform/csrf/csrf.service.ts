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
 * The token is an HMAC of the CSRF cookie value and of the session id cookie (empty before sign-in), so
 * no server-side storage is needed and a token minted for one session is useless in another: signing in
 * or out changes the session id, so the token changes with it (sign-in returns the new one).
 */
@Injectable()
export class CsrfService {
  constructor(@Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig) {}

  /** The session id cookie as the browser sent it, or "" when absent or malformed. */
  private sessionBinding(request: FastifyRequest): string {
    const sid = request.cookies[this.config.sessionCookieName];
    return sid !== undefined && COOKIE_ID.test(sid) ? sid : "";
  }

  private tokenFor(cookieId: string, sessionId: string): string {
    return createHmac("sha256", this.config.env.COOKIE_SECRET)
      .update(`csrf:${this.config.audience}:${cookieId}:${sessionId}`)
      .digest("base64url");
  }

  /** The token for a session that was just created in this request (its cookie is not on the request yet). */
  tokenForSession(request: FastifyRequest, sessionId: string): string {
    const cookieId = request.cookies[this.config.csrfCookieName];
    return this.tokenFor(
      cookieId !== undefined && COOKIE_ID.test(cookieId) ? cookieId : "",
      sessionId,
    );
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
    return this.tokenFor(id, this.sessionBinding(request));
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
    const expected = Buffer.from(this.tokenFor(cookieId, this.sessionBinding(request)));
    const given = Buffer.from(header);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      this.refuse("token_mismatch");
    }
  }

  private refuse(reason: string): never {
    throw new DomainError("CSRF_INVALID", undefined, { reason });
  }
}
