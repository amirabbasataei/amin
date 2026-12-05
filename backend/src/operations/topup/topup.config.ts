const SECOND = 1000;
const MINUTE = 60 * SECOND;

/** Top-up (DEVELOPMENT_PLAN.md Phase 15). Change a number here, not in a service. */
export const TOPUP = {
  /** Rial minor units. The demo's minimum. */
  minMinor: 10_000n,
  /** Rial minor units. Zarinpal's cap per payment (error -41: 100,000,000 toman). */
  maxMinor: 1_000_000_000n,
  /** A payment the gateway still calls "in progress" after this long is `expired` (no longer counts). */
  expiryMs: 30 * MINUTE,
  /** A row that never got a gateway id this long after it was written belongs to a request that died. */
  requestStaleMs: 2 * MINUTE,
  /** How long we keep asking about a payment before giving up (unanswered ones then need review). */
  watchMs: 24 * 60 * MINUTE,
  /** First check after the payer left for the gateway: most come back by themselves before it. */
  firstCheckMs: MINUTE,
  /** A row one worker has taken is left alone by the others for this long. */
  claimMs: MINUTE,
  batch: 20,
  /** How often the gateway's list of paid-but-unverified payments is read. */
  sweepEveryMs: MINUTE,
  description: "افزایش موجودی کیف امین",
} as const;
