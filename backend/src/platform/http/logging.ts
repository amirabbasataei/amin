import type { LoggerOptions } from "pino";

/**
 * Field names that must never reach a log line, wherever they appear (three levels deep).
 * Add a name here when a new sensitive field is introduced (DEVELOPMENT_PLAN.md section 5).
 */
export const REDACTED_KEYS = [
  "authorization",
  "cookie",
  "password",
  "newPassword",
  "otp",
  "otpCode",
  "totp",
  "totpSecret",
  "recoveryCode",
  "token",
  "secret",
  "phone",
  "phoneE164",
  "nationalId",
  "national_id",
  "iban",
  "fullName",
  "ownerName",
  "merchant_id",
  "merchantId",
  "card_hash",
  "cardHash",
  "card_pan",
];

export const REDACT_PATHS = [
  'req.headers["set-cookie"]',
  'res.headers["set-cookie"]',
  'headers["set-cookie"]',
  ...REDACTED_KEYS.flatMap((k) => [k, `*.${k}`, `*.*.${k}`, `*.*.*.${k}`]),
];

/** Request lines carry the path only: query strings may hold phone numbers or tokens. */
export function pathOnly(url: string | undefined): string | undefined {
  return url?.split("?", 1)[0];
}

export function buildLoggerOptions(level: string): LoggerOptions {
  return {
    level,
    redact: { paths: REDACT_PATHS, censor: "[redacted]" },
    serializers: {
      req(req: { method?: string; url?: string; id?: string; ip?: string }) {
        return { method: req.method, url: pathOnly(req.url), id: req.id, remoteAddress: req.ip };
      },
      res(res: { statusCode?: number }) {
        return { statusCode: res.statusCode };
      },
    },
  };
}
