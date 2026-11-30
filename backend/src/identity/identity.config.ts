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

export const SESSION = {
  /** A session nobody uses for this long ends. */
  idleMs: 7 * DAY,
  /** No session lives longer than this, however active. */
  absoluteMs: 30 * DAY,
  /** Signing in on an eleventh device ends the oldest session. */
  maxPerUser: 10,
} as const;
