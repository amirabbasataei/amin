/**
 * The payment gateway behind top-ups (DEVELOPMENT_PLAN.md section 7). The browser only ever carries the
 * payment's id to and from the gateway; whether money arrived is asked server-to-server, here.
 */
export const PAYMENT_GATEWAY = Symbol("PAYMENT_GATEWAY");

export type GatewayId = "fake" | "zarinpal";

export interface PaymentRequest {
  /** Rial minor units. */
  amountRialMinor: bigint;
  description: string;
  /** Where the gateway sends the payer's browser back to. */
  callbackUrl: string;
}

export interface StartedPayment {
  /** The gateway's id of this payment. */
  authority: string;
  /** Where to send the payer's browser. */
  redirectUrl: string;
}

export interface VerifiedPayment {
  kind: "paid";
  /** The gateway had verified it before (an earlier answer of ours may have been lost). */
  alreadyVerified: boolean;
  refId: string | null;
  cardPanMasked: string | null;
  cardHash: string | null;
  /** Rial minor units, as the gateway reports it. */
  feeMinor: bigint | null;
  feeType: string | null;
}

/** A definitive answer to "was this amount paid?". Anything less is a thrown `PaymentGatewayError`. */
export type VerifyOutcome =
  | VerifiedPayment
  | { kind: "not_paid"; code: string }
  | { kind: "amount_mismatch"; code: string }
  | { kind: "unknown_payment"; code: string };

/** What the gateway says about a payment. For deciding what to do next only: it never credits anything. */
export const INQUIRY_STATUSES = ["VERIFIED", "PAID", "IN_BANK", "FAILED", "REVERSED"] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];

export interface PaymentGateway {
  readonly id: GatewayId;
  /** True when no real money moves. */
  readonly sandbox: boolean;
  request(payment: PaymentRequest): Promise<StartedPayment>;
  redirectUrl(authority: string): string;
  /** Confirms a payment of exactly this amount. Safe to repeat. */
  verify(authority: string, amountRialMinor: bigint): Promise<VerifyOutcome>;
  inquiry(authority: string): Promise<InquiryStatus>;
  /** Ids of recent payments that were made but not verified yet. */
  listUnverified(): Promise<string[]>;
}

/**
 * No usable answer: the network, a timeout, an unreadable body, or the gateway refusing the call itself.
 * `code` is the gateway's own error code when it sent one. The message never carries request data (the
 * merchant id travels in every request body).
 */
export class PaymentGatewayError extends Error {
  constructor(
    readonly reason: "unavailable" | "refused",
    readonly code: string | null,
    detail: string,
  ) {
    super(`payment gateway ${reason}${code ? ` (code ${code})` : ""}: ${detail}`);
    this.name = "PaymentGatewayError";
  }
}

/** What an `authority` may look like; anything else is not looked up or stored. */
export const AUTHORITY_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
