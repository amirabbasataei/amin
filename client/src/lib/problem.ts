/**
 * A refused operation, as an error code plus parameters. This is the shape of the backend's
 * RFC 9457 problem+json body (`code`, `params`; DEVELOPMENT_PLAN.md §5), so swapping the temporary
 * store for the API changes where problems come from, not how they are shown. The Persian copy
 * lives in one place: `features/operations/problem-messages.ts`.
 *
 * Money in `params` is a number from the temporary store and a decimal string of minor units from the API.
 */
export type Problem =
  | { code: "ACCOUNT_READ_ONLY"; params: { stage: "moving" | "unmoved" } }
  | { code: "PRODUCT_UNAVAILABLE" }
  | { code: "FUNDS_FROZEN" }
  | { code: "POCKET_LOCKED"; params: { until: string } }
  | { code: "KYC_REQUIRED"; params: { required: number; current: number } }
  | { code: "BANK_UNVERIFIED" }
  | {
      code: "DAILY_LIMIT";
      params: { scope: "withdraw" | "tx" | "per_tx"; left: number | string; kyc: number };
    }
  | {
      code: "ASSET_RULE";
      params: {
        reason: "not_transferable" | "settling" | "not_convertible" | "locked";
        detail?: string;
        unlockAt?: string;
      };
    }
  | { code: "INSUFFICIENT_FUNDS"; params: { available: number } }
  | { code: "QUOTE_EXPIRED" }
  | { code: "PAYMENT_FAILED" }
  | { code: "PAYMENT_CANCELLED" }
  | { code: "PAYMENT_EXPIRED" }
  | { code: "PAYMENT_REVIEW" }
  | { code: "PSP_UNAVAILABLE" }
  | { code: "AMOUNT_OUT_OF_RANGE"; params: { minMinor: string; maxMinor: string } }
  | { code: "ACCOUNT_SUSPENDED" }
  /** Any other refusal, or no answer: `reason` is its one-sentence copy. */
  | { code: "NOT_SENT"; params: { reason: string } }
  | { code: "PAYOUT_RETURNED"; params: { amount: number; pocket: string } }
  | { code: "GIFT_CODE_INVALID" }
  | { code: "GIFT_CODE_USED" };

export type ProblemCode = Problem["code"];
