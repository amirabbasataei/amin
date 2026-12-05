import {
  AUTHORITY_PATTERN,
  INQUIRY_STATUSES,
  PaymentGatewayError,
  type InquiryStatus,
  type PaymentGateway,
  type PaymentRequest,
  type StartedPayment,
  type VerifyOutcome,
} from "./port";

export const ZARINPAL_LIVE = "https://payment.zarinpal.com";
export const ZARINPAL_SANDBOX_BASE = "https://sandbox.zarinpal.com";
const TIMEOUT_MS = 10_000;

export interface ZarinpalOptions {
  merchantId: string;
  sandbox: boolean;
  timeoutMs?: number;
  /** Injected by tests; nothing in a test or in CI reaches Zarinpal. */
  fetch?: typeof fetch;
}

interface Answer {
  httpStatus: number;
  data: Record<string, unknown> | null;
  errorCode: string | null;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** An integer code or id, as a string, from either a JSON number or a digit string. */
function intText(v: unknown): string | null {
  if (typeof v === "number") return Number.isSafeInteger(v) ? String(v) : null;
  return typeof v === "string" && /^-?\d{1,40}$/.test(v) ? v : null;
}

/**
 * The documented error shapes differ: `errors: {code, message, validations}`, or (inquiry)
 * `errors: {authority: ["Invalid authority.", "-54"]}`; success carries `errors: []`.
 */
function errorCodeOf(errors: unknown): string | null {
  if (!isObject(errors)) return null;
  const direct = intText(errors.code);
  if (direct) return direct;
  for (const value of Object.values(errors)) {
    if (!Array.isArray(value)) continue;
    const code = value.find((x): x is string => typeof x === "string" && /^-\d{1,4}$/.test(x));
    if (code) return code;
  }
  return null;
}

/** Never keep more of a card number than the first six and the last four digits. */
export function maskPan(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const compact = value.replace(/[^0-9*xX]/g, "").replace(/[xX]/g, "*");
  if (compact.length < 10 || compact.length > 24) return null;
  const shown = compact.replace(/\*/g, "").length;
  if (compact.includes("*") && shown <= 10) return compact;
  return `${compact.slice(0, 6)}******${compact.slice(-4)}`;
}

const text = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.length > 0 && v.length <= max ? v : null;

/**
 * Zarinpal payment gateway, API v4 (https://www.zarinpal.com/docs/paymentGateway/, read 2026-12-05).
 * Amounts are sent in rial (`currency: "IRR"`; verify has no currency field) with `auto_verify: false`, so
 * nothing is final until we verify it. The documentation gives no HTTP status for errors and no error body
 * for request or verify, so every answer is judged by its body, and anything unrecognised means "no answer".
 */
export class ZarinpalGateway implements PaymentGateway {
  readonly id = "zarinpal" as const;
  readonly sandbox: boolean;
  private readonly base: string;

  constructor(private readonly options: ZarinpalOptions) {
    this.sandbox = options.sandbox;
    this.base = options.sandbox ? ZARINPAL_SANDBOX_BASE : ZARINPAL_LIVE;
  }

  redirectUrl(authority: string): string {
    return `${this.base}/pg/StartPay/${encodeURIComponent(authority)}`;
  }

  async request(payment: PaymentRequest): Promise<StartedPayment> {
    const answer = await this.call(
      "request",
      {
        currency: "IRR",
        description: payment.description,
        callback_url: payment.callbackUrl,
        metadata: { auto_verify: false },
      },
      payment.amountRialMinor,
    );
    const code = intText(answer.data?.code);
    const authority = answer.data?.authority;
    if (code === "100" && typeof authority === "string" && AUTHORITY_PATTERN.test(authority)) {
      return { authority, redirectUrl: this.redirectUrl(authority) };
    }
    const failure = answer.errorCode ?? code;
    throw new PaymentGatewayError(
      failure ? "refused" : "unavailable",
      failure,
      `request answered HTTP ${answer.httpStatus} without a payment`,
    );
  }

  async verify(authority: string, amountRialMinor: bigint): Promise<VerifyOutcome> {
    const answer = await this.call("verify", { authority }, amountRialMinor);
    const data = answer.data;
    const success = intText(data?.code);
    if (data && (success === "100" || success === "101")) {
      const fee = intText(data.fee);
      return {
        kind: "paid",
        alreadyVerified: success === "101",
        refId: intText(data.ref_id),
        cardPanMasked: maskPan(data.card_pan),
        cardHash: text(data.card_hash, 128),
        feeMinor: fee && !fee.startsWith("-") ? BigInt(fee) : null,
        feeType: text(data.fee_type, 20),
      };
    }
    const code = answer.errorCode ?? success;
    if (code === "-50") return { kind: "amount_mismatch", code };
    if (code === "-51") return { kind: "not_paid", code };
    // Another terminal's payment, an invalid id, or no such payment.
    if (code === "-53" || code === "-54" || code === "-55")
      return { kind: "unknown_payment", code };
    throw new PaymentGatewayError(
      "unavailable",
      code,
      `verify answered HTTP ${answer.httpStatus} without a verdict`,
    );
  }

  async inquiry(authority: string): Promise<InquiryStatus> {
    const answer = await this.call("inquiry", { authority });
    const raw = answer.data?.status;
    const status = INQUIRY_STATUSES.find((s) => s === raw);
    if (status) return status;
    throw new PaymentGatewayError(
      "unavailable",
      answer.errorCode ?? intText(answer.data?.code),
      `inquiry answered HTTP ${answer.httpStatus} without a known status`,
    );
  }

  async listUnverified(): Promise<string[]> {
    const answer = await this.call("unVerified", {});
    const list = answer.data?.authorities;
    if (intText(answer.data?.code) !== "100" || !Array.isArray(list)) {
      throw new PaymentGatewayError(
        "unavailable",
        answer.errorCode ?? intText(answer.data?.code),
        `unVerified answered HTTP ${answer.httpStatus} without a list`,
      );
    }
    return list
      .map((item) => (isObject(item) ? item.authority : null))
      .filter((a): a is string => typeof a === "string" && AUTHORITY_PATTERN.test(a));
  }

  private async call(
    method: "request" | "verify" | "inquiry" | "unVerified",
    fields: Record<string, unknown>,
    amountRialMinor?: bigint,
  ): Promise<Answer> {
    const json = JSON.stringify({ merchant_id: this.options.merchantId, ...fields });
    // The API wants an integer. It is written into the text from the bigint, so no `number` ever holds it.
    const body =
      amountRialMinor === undefined
        ? json
        : `${json.slice(0, -1)},"amount":${amountRialMinor.toString(10)}}`;
    const doFetch = this.options.fetch ?? fetch;
    let status: number;
    let raw: string;
    try {
      const res = await doFetch(`${this.base}/pg/v4/payment/${method}.json`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body,
        redirect: "error",
        signal: AbortSignal.timeout(this.options.timeoutMs ?? TIMEOUT_MS),
      });
      status = res.status;
      raw = await res.text();
    } catch (err) {
      const name = err instanceof Error ? err.name : "Error";
      throw new PaymentGatewayError("unavailable", null, `${method} failed (${name})`);
    }
    let parsed: unknown;
    try {
      // Reference numbers and fees are read as text, so a long one keeps every digit.
      parsed = JSON.parse(raw.replace(/"(ref_id|fee)"\s*:\s*(\d+)/g, '"$1":"$2"'));
    } catch {
      throw new PaymentGatewayError(
        "unavailable",
        null,
        `${method} answered HTTP ${status}, not JSON`,
      );
    }
    const root = isObject(parsed) ? parsed : {};
    return {
      httpStatus: status,
      data: isObject(root.data) ? root.data : null,
      errorCode: errorCodeOf(root.errors),
    };
  }
}
