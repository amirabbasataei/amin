const DAY = 24 * 60 * 60 * 1000;

/** Pockets (DEVELOPMENT_PLAN.md Phase 11). Change a number here, not in a service. */
export const POCKETS = {
  /** Goal pockets one customer may have. */
  maxGoals: 30,
  defaultColor: "firoozeh",
  defaultIcon: "gift",
  /** The furthest a lock may end: the lock cannot be lifted, so an absurd date would trap the money for good. */
  maxLockMs: 10 * 365 * DAY,
} as const;

/** Transaction list paging. */
export const TRANSACTIONS = {
  defaultLimit: 30,
  maxLimit: 100,
} as const;
