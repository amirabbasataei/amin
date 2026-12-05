import { TOPUP } from "./topup.config";

export const TOPUP_STATUSES = [
  "created",
  "pending",
  "succeeded",
  "cancelled",
  "failed",
  "expired",
  "needs_review",
] as const;
export type TopupStatus = (typeof TOPUP_STATUSES)[number];

/** Waiting for the payment. */
export const isOpen = (s: TopupStatus) => s === "created" || s === "pending";
/** Nothing automatic changes these any more. */
export const isSettled = (s: TopupStatus) => s === "succeeded" || s === "needs_review";

export const watchIsOver = (now: Date, createdAt: Date) =>
  now.getTime() - createdAt.getTime() >= TOPUP.watchMs;

const SECOND = 1000;
const MINUTE = 60 * SECOND;

/**
 * When to ask the gateway again. `urgent`: there is reason to believe the money left the payer's card, and an
 * unverified payment is given back after a window the gateway does not publish, so ask often. Otherwise the
 * payment is probably still open or abandoned, and the check that applies the expiry is not postponed past it.
 */
export function nextCheckAt(input: {
  now: Date;
  createdAt: Date;
  expiresAt: Date;
  urgent: boolean;
}): Date {
  const now = input.now.getTime();
  const age = now - input.createdAt.getTime();
  const delay = input.urgent
    ? age < 5 * MINUTE
      ? 15 * SECOND
      : age < 30 * MINUTE
        ? MINUTE
        : 10 * MINUTE
    : age < 15 * MINUTE
      ? MINUTE
      : age < TOPUP.expiryMs
        ? 2 * MINUTE
        : 30 * MINUTE;
  const next = now + delay;
  const expires = input.expiresAt.getTime();
  return new Date(!input.urgent && now < expires && next > expires ? expires : next);
}
