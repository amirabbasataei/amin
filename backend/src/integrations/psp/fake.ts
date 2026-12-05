import { createHash, randomBytes } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { pspCallbackBase } from "../../config/env";
import { Clock } from "../../platform/clock/clock";
import { PLATFORM_CONFIG, type PlatformConfig } from "../../platform/platform.config";
import {
  PaymentGatewayError,
  type InquiryStatus,
  type PaymentGateway,
  type PaymentRequest,
  type StartedPayment,
  type VerifyOutcome,
} from "./port";

export const FAKE_PSP_PATH = "/fake-psp/pay";
/** How long a "pending" payment of the fake page leaves the gateway without an answer. */
export const FAKE_PENDING_MS = 15_000;
const FAKE_FEE_MINOR = 3_500n;

export type FakeMethod = "request" | "verify" | "inquiry" | "unVerified";

export interface FakePayment {
  authority: string;
  amountRialMinor: bigint;
  callbackUrl: string;
  status: InquiryStatus;
  /** verify and inquiry answer nothing before this instant. */
  silentUntil: number;
}

/**
 * The development and test gateway (refused in production by `loadEnv`). Payments live in this process's
 * memory: a restart forgets them, and a top-up left pending across it ends up needing review. Its payment
 * page (`fake-page.ts`) replaces the demo's gateway scenario; tests drive the same methods directly.
 */
@Injectable()
export class FakePaymentGateway implements PaymentGateway {
  readonly id = "fake" as const;
  readonly sandbox = true;
  /** Test hook: methods that currently do not answer. */
  readonly down = new Set<FakeMethod>();
  /** Test hook: how often each method was asked. */
  readonly calls: Record<FakeMethod, number> = {
    request: 0,
    verify: 0,
    inquiry: 0,
    unVerified: 0,
  };
  private readonly payments = new Map<string, FakePayment>();

  constructor(
    @Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  redirectUrl(authority: string): string {
    return `${pspCallbackBase(this.config.env)}${FAKE_PSP_PATH}/${authority}`;
  }

  request(payment: PaymentRequest): Promise<StartedPayment> {
    return this.answer("request", () => {
      const authority = `F${randomBytes(18).toString("hex").slice(0, 35)}`;
      this.payments.set(authority, {
        authority,
        amountRialMinor: payment.amountRialMinor,
        callbackUrl: payment.callbackUrl,
        status: "IN_BANK",
        silentUntil: 0,
      });
      return { authority, redirectUrl: this.redirectUrl(authority) };
    });
  }

  verify(authority: string, amountRialMinor: bigint): Promise<VerifyOutcome> {
    return this.answer("verify", (): VerifyOutcome => {
      const p = this.payments.get(authority);
      if (!p) return { kind: "unknown_payment", code: "-54" };
      this.requireTalking(p);
      if (p.amountRialMinor !== amountRialMinor) return { kind: "amount_mismatch", code: "-50" };
      if (p.status !== "PAID" && p.status !== "VERIFIED") return { kind: "not_paid", code: "-51" };
      const alreadyVerified = p.status === "VERIFIED";
      p.status = "VERIFIED";
      return {
        kind: "paid",
        alreadyVerified,
        refId: String(
          BigInt(`0x${createHash("sha256").update(authority).digest("hex").slice(0, 10)}`),
        ),
        cardPanMasked: "502229******1234",
        cardHash: createHash("sha256").update(`card:${authority}`).digest("hex").toUpperCase(),
        feeMinor: FAKE_FEE_MINOR,
        feeType: "Merchant",
      };
    });
  }

  inquiry(authority: string): Promise<InquiryStatus> {
    return this.answer("inquiry", () => {
      const p = this.payments.get(authority);
      if (!p) throw new PaymentGatewayError("unavailable", "-54", "unknown authority");
      this.requireTalking(p);
      return p.status;
    });
  }

  listUnverified(): Promise<string[]> {
    return this.answer("unVerified", () =>
      [...this.payments.values()].filter((p) => p.status === "PAID").map((p) => p.authority),
    );
  }

  // The payer's side: what the payment page (or a test) does.

  find(authority: string): FakePayment | undefined {
    return this.payments.get(authority);
  }

  /** The money leaves the payer's card. `silentMs` delays every answer about it (a slow bank). */
  pay(authority: string, silentMs = 0): void {
    const p = this.payments.get(authority);
    if (p?.status !== "IN_BANK") return;
    p.status = "PAID";
    p.silentUntil = this.clock.now().getTime() + silentMs;
  }

  /** The payment ends without money moving (cancelled, or refused by the bank). */
  decline(authority: string): void {
    const p = this.payments.get(authority);
    if (p?.status === "IN_BANK") p.status = "FAILED";
  }

  /** Test hook: what the gateway holds for this payment, whatever was asked of it. */
  tamper(
    authority: string,
    change: Partial<Pick<FakePayment, "amountRialMinor" | "status">>,
  ): void {
    const p = this.payments.get(authority);
    if (p) Object.assign(p, change);
  }

  /** The address the payer's browser is sent back to, as Zarinpal builds it. */
  returnUrl(authority: string, status: "OK" | "NOK"): string | null {
    const p = this.payments.get(authority);
    if (!p) return null;
    const url = new URL(p.callbackUrl);
    url.searchParams.set("Authority", authority);
    url.searchParams.set("Status", status);
    return url.href;
  }

  private requireTalking(p: FakePayment): void {
    if (p.silentUntil > this.clock.now().getTime()) {
      throw new PaymentGatewayError("unavailable", null, "the bank has not answered yet");
    }
  }

  private answer<T>(method: FakeMethod, work: () => T): Promise<T> {
    this.calls[method]++;
    if (this.down.has(method)) {
      return Promise.reject(new PaymentGatewayError("unavailable", null, `${method} is down`));
    }
    try {
      return Promise.resolve(work());
    } catch (err) {
      return Promise.reject(err as Error);
    }
  }
}
