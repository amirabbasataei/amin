import { z } from "zod";
import { normalizeIranMobile, toAsciiDigits } from "./phone";
import { OTP, STEP_UP_PURPOSES } from "./identity.config";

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
  kycLevel: z
    .number()
    .int()
    .min(0)
    .max(3)
    .describe("0 = identity not verified yet; 1-3 are the KYC levels (see GET /kyc)"),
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

// ---- Passkeys and step-up (Phase 9) ----------------------------------------------------------------

const base64url = z
  .string()
  .max(16384)
  .regex(/^[A-Za-z0-9_-]*$/, "base64url");

/** The JSON a browser's `navigator.credentials.create()` result serializes to (@simplewebauthn/browser). */
export const registrationCredential = z.object({
  id: base64url.min(16).max(1024),
  rawId: base64url.max(1024),
  type: z.literal("public-key"),
  response: z.object({
    clientDataJSON: base64url.min(1),
    attestationObject: base64url.min(1),
    transports: z.array(z.string().max(24)).max(8).optional(),
  }),
  clientExtensionResults: z.record(z.string(), z.unknown()).default({}),
});

/** The JSON of a `navigator.credentials.get()` result. */
export const authenticationCredential = z.object({
  id: base64url.min(16).max(1024),
  rawId: base64url.max(1024),
  type: z.literal("public-key"),
  response: z.object({
    clientDataJSON: base64url.min(1),
    authenticatorData: base64url.min(1),
    signature: base64url.min(1),
    userHandle: base64url.nullish().transform((v) => v ?? undefined),
  }),
  clientExtensionResults: z.record(z.string(), z.unknown()).default({}),
});

export const challengeOptions = z.object({
  challengeId: z.string().describe("Send back with the browser's answer; single use, 5 minutes."),
  options: z
    .record(z.string(), z.unknown())
    .describe("Pass as `optionsJSON` to `startRegistration` / `startAuthentication`."),
});

export const passkeyRegisterBody = z.object({
  challengeId: z.string().min(16).max(64),
  credential: registrationCredential,
  name: z.string().trim().min(1).max(60).optional(),
});
export const passkeyLoginBody = z.object({
  challengeId: z.string().min(16).max(64),
  credential: authenticationCredential,
});

export const passkeyView = z.object({
  id: z.uuid(),
  name: z.string(),
  createdAt: z.string().describe("ISO 8601, UTC"),
  lastUsedAt: z.string().nullable(),
  deviceType: z.enum(["singleDevice", "multiDevice"]),
  backedUp: z.boolean(),
});
export const passkeysResponse = z.object({ passkeys: z.array(passkeyView) });
export const passkeyParams = z.object({ id: z.uuid() });

export const stepUpPurposeField = z.enum(STEP_UP_PURPOSES);
export const stepUpOtpRequestBody = z.object({ purpose: stepUpPurposeField });
export const stepUpOtpBody = z.object({ purpose: stepUpPurposeField, code: otpCodeField });
export const stepUpPasskeyOptionsBody = z.object({ purpose: stepUpPurposeField });
export const stepUpPasskeyBody = z.object({
  purpose: stepUpPurposeField,
  challengeId: z.string().min(16).max(64),
  credential: authenticationCredential,
});
export const stepUpGranted = z.object({
  purpose: stepUpPurposeField,
  validUntil: z.string().describe("ISO 8601, UTC: when the check stops counting"),
});

export const legacyLinkBody = z.object({ phone: phoneField });
