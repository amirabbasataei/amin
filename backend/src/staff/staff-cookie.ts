import type { FastifyReply } from "fastify";
import type { PlatformConfig } from "../platform/platform.config";
import { STAFF_SESSION } from "./staff.config";

/**
 * The staff session cookie: opaque id only, HttpOnly, SameSite=Strict, no Domain. In production the name
 * is `__Host-amin_admin_sid` (Secure, Path=/); development drops the prefix because it needs Secure.
 * It never outlives the 8 hour absolute limit.
 */
function options(config: PlatformConfig) {
  return { httpOnly: true, sameSite: "strict" as const, secure: config.cookieSecure, path: "/" };
}

export function setStaffCookie(reply: FastifyReply, config: PlatformConfig, sid: string): void {
  void reply.setCookie(config.sessionCookieName, sid, {
    ...options(config),
    maxAge: Math.floor(STAFF_SESSION.absoluteMs / 1000),
  });
}

export function clearStaffCookie(reply: FastifyReply, config: PlatformConfig): void {
  void reply.clearCookie(config.sessionCookieName, options(config));
}
