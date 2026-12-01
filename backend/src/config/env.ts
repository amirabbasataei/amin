import { z } from "zod";
import { parseCidrs } from "../admin/ip-allowlist";
import { parseEncryptionKey } from "../platform/crypto/crypto.service";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  /** Admin listener (DEVELOPMENT_PLAN.md D2). Bind it to an internal interface or VPN only. */
  ADMIN_PORT: z.coerce.number().int().positive().default(4001),
  ADMIN_HOST: z.string().min(1).default("127.0.0.1"),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  CLIENT_ORIGIN: z.string().url(),
  ADMIN_ORIGIN: z.string().url().default("http://localhost:3200"),
  COOKIE_SECRET: z.string().min(32),
  /**
   * 32 random bytes (64 hex or 44 base64 characters) for AES-256-GCM at rest (staff TOTP secrets) and the
   * keyed hash of recovery codes. Generate with `openssl rand -base64 32`. Losing it locks every staff
   * member out of their authenticator; changing it requires re-enrolling them.
   */
  ENCRYPTION_KEY: z.string().refine((v) => {
    try {
      parseEncryptionKey(v);
      return true;
    } catch {
      return false;
    }
  }, "must be 32 bytes as 64 hex or 44 base64 characters"),
  /**
   * Optional comma-separated CIDRs (`10.0.0.0/8,192.168.1.5,fd00::/8`). When set, the admin listener
   * answers 403 to every other client address. Empty or unset: no address restriction.
   */
  ADMIN_ALLOWED_CIDRS: z
    .string()
    .optional()
    .transform((v, ctx) => {
      try {
        return parseCidrs(v ?? "");
      } catch (err) {
        ctx.addIssue({ code: "custom", message: (err as Error).message });
        return z.NEVER;
      }
    }),
  /** Publish outbox events to the job queue from this process (public app). Turn off to run no relay. */
  OUTBOX_RELAY: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  OUTBOX_POLL_MS: z.coerce.number().int().min(50).default(1000),
  /** `fake` keeps codes in memory (logged in development only); production must use a real provider. */
  SMS_PROVIDER: z.enum(["fake", "kavenegar"]).default("fake"),
  KAVENEGAR_API_KEY: z.string().min(1).optional(),
  /** The Verify/Lookup template that carries the OTP as `%token`. */
  KAVENEGAR_OTP_TEMPLATE: z.string().min(1).optional(),
  /**
   * Identity, KYC and bank-account inquiries (DEVELOPMENT_PLAN.md D6). `fake` answers from in-memory rules
   * and is refused in production. `none` has no provider behind it: every inquiry answers 503
   * `KYC_PROVIDER_UNAVAILABLE`. The real Finnotech or Jibit adapter is added when a contract exists.
   */
  KYC_PROVIDER: z.enum(["fake", "none"]).default("fake"),
  /**
   * Shared secret the provider sends in `X-Webhook-Secret` when it calls `POST /webhooks/kyc`. Unset: the
   * webhook answers 404. The webhook only tells us *which* case changed; the decision is re-read from the
   * provider, so a forged call can at worst trigger a status check.
   */
  KYC_WEBHOOK_SECRET: z.string().min(16).optional(),
  /** How often the poller re-checks pending provider cases. 0 turns it off. */
  KYC_POLL_MS: z.coerce.number().int().min(0).default(60_000),
  /**
   * WebAuthn relying party. `WEBAUTHN_RP_ID` is a registrable domain suffix of the customer app's host
   * (default: that host, e.g. `localhost` or `app.example.ir`). Passkeys are bound to it for good:
   * changing it makes every registered passkey unusable. `WEBAUTHN_ORIGIN` is the exact origin the
   * browser reports (default: `CLIENT_ORIGIN`).
   */
  WEBAUTHN_RP_ID: z.string().min(1).optional(),
  WEBAUTHN_RP_NAME: z.string().min(1).max(60).default("Kif"),
  WEBAUTHN_ORIGIN: z.string().url().optional(),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
});

export type Env = z.infer<typeof schema>;

/** Fails fast at boot if configuration is missing or malformed. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid environment: ${JSON.stringify(parsed.error.flatten().fieldErrors)}`);
  }
  if (parsed.data.PORT === parsed.data.ADMIN_PORT) {
    throw new Error("Invalid environment: PORT and ADMIN_PORT must differ");
  }
  const env = parsed.data;
  if (env.SMS_PROVIDER === "kavenegar" && (!env.KAVENEGAR_API_KEY || !env.KAVENEGAR_OTP_TEMPLATE)) {
    throw new Error(
      "Invalid environment: SMS_PROVIDER=kavenegar needs KAVENEGAR_API_KEY and KAVENEGAR_OTP_TEMPLATE",
    );
  }
  if (env.NODE_ENV === "production" && env.SMS_PROVIDER === "fake") {
    throw new Error("Invalid environment: SMS_PROVIDER=fake is not allowed in production");
  }
  if (env.NODE_ENV === "production" && env.KYC_PROVIDER === "fake") {
    throw new Error("Invalid environment: KYC_PROVIDER=fake is not allowed in production");
  }
  const origin = new URL(env.WEBAUTHN_ORIGIN ?? env.CLIENT_ORIGIN);
  const rpId = env.WEBAUTHN_RP_ID ?? origin.hostname;
  if (origin.hostname !== rpId && !origin.hostname.endsWith(`.${rpId}`)) {
    throw new Error(
      "Invalid environment: WEBAUTHN_RP_ID must be the host of the origin or a parent domain of it",
    );
  }
  // Browsers only run WebAuthn in a secure context: https, or plain http on localhost.
  if (origin.protocol !== "https:" && origin.hostname !== "localhost") {
    throw new Error(
      "Invalid environment: the WebAuthn origin must be https (http only for localhost)",
    );
  }
  return env;
}

/** The relying party the passkey code uses, derived from the environment. */
export function webauthnConfig(env: Env): { rpId: string; rpName: string; origin: string } {
  const origin = new URL(env.WEBAUTHN_ORIGIN ?? env.CLIENT_ORIGIN);
  return {
    rpId: env.WEBAUTHN_RP_ID ?? origin.hostname,
    rpName: env.WEBAUTHN_RP_NAME,
    origin: origin.origin,
  };
}
