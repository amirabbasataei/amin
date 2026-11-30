import { z } from "zod";
import { normalizeIranMobile, toAsciiDigits } from "./phone";
import { OTP } from "./identity.config";

/** An Iranian mobile number in any common spelling; the handler receives `+98…` (E.164). */
export const phoneField = z
  .string()
  .max(32)
  .transform((value, ctx) => {
    const normalized = normalizeIranMobile(value);
    if (!normalized) {
      ctx.issues.push({
        code: "custom",
        message: "Enter an Iranian mobile number such as 09121234567",
        input: value,
      });
      return z.NEVER;
    }
    return normalized;
  });

/** The code as typed (Persian digits allowed); the handler receives ASCII digits. */
export const otpCodeField = z
  .string()
  .max(16)
  .transform((value, ctx) => {
    const digits = toAsciiDigits(value.trim());
    if (!new RegExp(`^\\d{${OTP.digits}}$`).test(digits)) {
      ctx.issues.push({
        code: "custom",
        message: `The code is ${OTP.digits} digits`,
        input: value,
      });
      return z.NEVER;
    }
    return digits;
  });

export const otpRequestBody = z.object({ phone: phoneField });
export const otpRequestResponse = z.object({
  expiresInSeconds: z.number().int(),
  resendAfterSeconds: z.number().int(),
});

export const otpVerifyBody = z.object({ phone: phoneField, code: otpCodeField });

export const userView = z.object({
  id: z.uuid(),
  phone: z.string().describe("E.164, e.g. +989121234567"),
  fullName: z.string().nullable(),
  kycLevel: z.number().int().min(1).max(3),
});
export type UserView = z.infer<typeof userView>;

export const verifyResponse = z.object({
  user: userView,
  csrfToken: z
    .string()
    .describe("The CSRF token for the new session: use it from now on instead of the earlier one."),
});

export const sessionView = z.object({
  id: z.uuid(),
  current: z.boolean(),
  createdAt: z.string().describe("ISO 8601, UTC"),
  userAgent: z.string().nullable(),
  ipHint: z.string().nullable(),
});
export const sessionsResponse = z.object({ sessions: z.array(sessionView) });

export const sessionParams = z.object({ id: z.uuid() });

export const legacyLinkBody = z.object({ phone: phoneField });
