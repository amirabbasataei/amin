import type { FastifyReply } from "fastify";
import type { PlatformConfig } from "../platform/platform.config";
import { SESSION } from "./identity.config";

/**
 * The session cookie: opaque id only, HttpOnly, SameSite=Strict, no Domain. In production the name
 * carries `__Host-`, which makes browsers insist on Secure, Path=/ and no Domain.
 */
function options(config: PlatformConfig) {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: config.cookieSecure,
    path: "/",
  };
}

export function setSessionCookie(reply: FastifyReply, config: PlatformConfig, sid: string): void {
  void reply.setCookie(config.sessionCookieName, sid, {
    ...options(config),
    maxAge: Math.floor(SESSION.absoluteMs / 1000),
  });
}

export function clearSessionCookie(reply: FastifyReply, config: PlatformConfig): void {
  void reply.clearCookie(config.sessionCookieName, options(config));
}
