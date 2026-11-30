import { z } from "zod";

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
  return env;
}
