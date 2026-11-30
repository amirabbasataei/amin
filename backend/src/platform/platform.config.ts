import type { Env } from "../config/env";

export type Audience = "public" | "admin";

/** What differs between the two listeners (DEVELOPMENT_PLAN.md D2). */
export interface PlatformConfig {
  audience: Audience;
  env: Env;
  /** The only browser origin allowed to call this listener with credentials. */
  allowedOrigin: string;
  csrfCookieName: string;
  /** The opaque session id cookie (customer: Phase 6, staff: Phase 7). The CSRF token is bound to it. */
  sessionCookieName: string;
  /** `__Host-` cookies need Secure, which plain http://localhost can't set in every browser. */
  cookieSecure: boolean;
}

export const PLATFORM_CONFIG = Symbol("PLATFORM_CONFIG");

export function platformConfig(audience: Audience, env: Env): PlatformConfig {
  const production = env.NODE_ENV === "production";
  const prefix = production ? "__Host-" : "";
  return {
    audience,
    env,
    allowedOrigin: audience === "admin" ? env.ADMIN_ORIGIN : env.CLIENT_ORIGIN,
    csrfCookieName: `${prefix}${audience === "admin" ? "amin_admin_csrf" : "kif_csrf"}`,
    sessionCookieName: `${prefix}${audience === "admin" ? "amin_admin_sid" : "kif_sid"}`,
    cookieSecure: production,
  };
}
