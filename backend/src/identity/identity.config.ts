const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** One-time codes and sessions (DEVELOPMENT_PLAN.md Phase 6). Change a number here, not in a service. */
export const OTP = {
  digits: 6,
  ttlMs: 2 * MINUTE,
  /** Minimum gap between two codes for the same number. */
  resendCooldownMs: MINUTE,
  /** Wrong guesses allowed per code; the last one locks the number. */
  maxAttempts: 5,
  lockoutMs: 15 * MINUTE,
  /** Codes sent per number per window. */
  phoneRequests: { max: 5, windowMs: HOUR },
  /** Codes requested per client address per window (any number). */
  ipRequests: { max: 20, windowMs: HOUR },
  /** Verify calls per client address per window (any number). */
  ipVerifies: { max: 30, windowMs: 10 * MINUTE },
} as const;

/** Purposes a step-up can be granted for. A grant for one purpose never satisfies another. */
export const STEP_UP_PURPOSES = [
  "withdraw",
  "bank_account",
  "passkey",
  "gift",
  "org_withdraw",
  "pocket_lock",
] as const;
export type StepUpPurpose = (typeof STEP_UP_PURPOSES)[number];

/** Passkeys and step-up (DEVELOPMENT_PLAN.md Phase 9). */
export const PASSKEY = {
  /** How long a registration or sign-in challenge is valid (single use). */
  challengeTtlMs: 5 * MINUTE,
  /** Registered passkeys per customer. */
  maxPerUser: 10,
  /** Sign-in challenges and verifications per client address per window. */
  ipLoginAttempts: { max: 30, windowMs: 10 * MINUTE },
  /** Wrong step-up passkey assertions per session before the session's step-up is refused for a while. */
  stepUpFailures: { max: 5, windowMs: 15 * MINUTE },
} as const;

export const STEP_UP = {
  /** After a fresh OTP or passkey check, a purpose stays unlocked for this long (not renewed by use). */
  windowMs: 5 * MINUTE,
} as const;

export const SESSION = {
  /** A session nobody uses for this long ends. */
  idleMs: 7 * DAY,
  /** No session lives longer than this, however active. */
  absoluteMs: 30 * DAY,
  /** Signing in on an eleventh device ends the oldest session. */
  maxPerUser: 10,
} as const;
