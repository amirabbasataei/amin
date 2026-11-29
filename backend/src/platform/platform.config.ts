import type { Env } from "../config/env";

export type Audience = "public" | "admin";

/** What differs between the two listeners (DEVELOPMENT_PLAN.md D2). */
export interface PlatformConfig {
  audience: Audience;
  env: Env;
  /** The only browser origin allowed to call this listener with credentials. */
  allowedOrigin: string;
  csrfCookieName: string;
  /** `__Host-` cookies need Secure, which plain http://localhost can't set in every browser. */
  cookieSecure: boolean;
}

export const PLATFORM_CONFIG = Symbol("PLATFORM_CONFIG");

export function platformConfig(audience: Audience, env: Env): PlatformConfig {
  const production = env.NODE_ENV === "production";
  const base = audience === "admin" ? "amin_admin_csrf" : "kif_csrf";
  return {
    audience,
    env,
    allowedOrigin: audience === "admin" ? env.ADMIN_ORIGIN : env.CLIENT_ORIGIN,
    csrfCookieName: production ? `__Host-${base}` : base,
    cookieSecure: production,
  };
}
