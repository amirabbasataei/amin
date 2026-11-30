const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** Staff sign-in and sessions (DEVELOPMENT_PLAN.md D3, Phase 7). Change a number here, not in a service. */
export const STAFF_SESSION = {
  /** A verified session nobody uses for this long ends. */
  idleMs: 15 * MINUTE,
  /** No session lives longer than this, however active. */
  absoluteMs: 8 * HOUR,
  /** After the password, the member has this long to finish the second factor (or enrolment). */
  partialMs: 5 * MINUTE,
  /** A sensitive action needs a second-factor confirmation no older than this. */
  reauthWindowMs: 5 * MINUTE,
  /** Sessions per member; signing in beyond it ends the oldest. */
  maxPerStaff: 5,
} as const;

export const STAFF_LOGIN = {
  /** Wrong passwords per login name within the window, then the name is locked for `lockoutMs`. */
  maxPasswordFailures: 5,
  /** Wrong second-factor codes per member (all sessions together) within the window. */
  maxSecondFactorFailures: 5,
  failureWindowMs: 15 * MINUTE,
  lockoutMs: 15 * MINUTE,
  /** Password attempts per client address (any login name). */
  ipAttempts: { max: 30, windowMs: 10 * MINUTE },
} as const;

export const TOTP = {
  period: 30,
  digits: 6,
  /** Codes from one step before or after the current one are accepted (clock drift). */
  toleranceSeconds: 30,
  issuer: "Amin Admin",
} as const;

export const RECOVERY_CODES = { count: 10 } as const;

export const PASSWORD = {
  minLength: 12,
  maxLength: 128,
} as const;
