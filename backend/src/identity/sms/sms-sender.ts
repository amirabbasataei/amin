import { Inject, Injectable, Logger } from "@nestjs/common";
import { PLATFORM_CONFIG, type PlatformConfig } from "../../platform/platform.config";
import { toLocalFormat } from "../phone";

/** Why a message could not be handed to the provider. Never carries the code, the number or the API key. */
export class SmsDeliveryError extends Error {
  constructor(reason: string) {
    super(`SMS delivery failed: ${reason}`);
    this.name = "SmsDeliveryError";
  }
}

/**
 * The SMS provider port (DEVELOPMENT_PLAN.md D6). Domain code depends on this class only; the adapter is
 * chosen by `SMS_PROVIDER`. Implementations must not log the code or the full number.
 */
export abstract class SmsSender {
  /** Sends a one-time code to an E.164 number. Rejects with `SmsDeliveryError` when the provider refuses. */
  abstract sendOtp(phoneE164: string, code: string): Promise<void>;
}

export interface SentSms {
  phoneE164: string;
  code: string;
}

/** Dev and test adapter: keeps messages in memory so a test can read the code the user "received". */
@Injectable()
export class FakeSmsSender extends SmsSender {
  readonly sent: SentSms[] = [];
  /** Set to make the next sends fail, to test the provider-down path. */
  failing = false;
  private readonly log = new Logger("FakeSms");

  constructor(@Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig) {
    super();
  }

  sendOtp(phoneE164: string, code: string): Promise<void> {
    if (this.failing) return Promise.reject(new SmsDeliveryError("fake provider is down"));
    this.sent.push({ phoneE164, code });
    // The only way to sign in on a dev machine without a provider. Never in test or production output.
    if (this.config.env.NODE_ENV === "development") {
      this.log.warn(`one-time code for ${phoneE164}: ${code}`);
    }
    return Promise.resolve();
  }

  /** The most recent code sent to a number. */
  lastCode(phoneE164: string): string | undefined {
    return this.sent.filter((m) => m.phoneE164 === phoneE164).at(-1)?.code;
  }
}

const KAVENEGAR_TIMEOUT_MS = 5000;

/**
 * Kavenegar Verify/Lookup. The template carries the code as `%token`. The API key sits in the URL path
 * (that is how Kavenegar authenticates), so errors are reported without the URL, and the code and the
 * receptor travel in the POST body, not in a query string that proxies might log.
 */
@Injectable()
export class KavenegarSmsSender extends SmsSender {
  constructor(@Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig) {
    super();
  }

  async sendOtp(phoneE164: string, code: string): Promise<void> {
    const { KAVENEGAR_API_KEY: apiKey, KAVENEGAR_OTP_TEMPLATE: template } = this.config.env;
    if (!apiKey || !template) throw new SmsDeliveryError("Kavenegar is not configured");

    let response: Response;
    try {
      response = await fetch(
        `https://api.kavenegar.com/v1/${encodeURIComponent(apiKey)}/verify/lookup.json`,
        {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            receptor: toLocalFormat(phoneE164),
            token: code,
            template,
          }),
          signal: AbortSignal.timeout(KAVENEGAR_TIMEOUT_MS),
        },
      );
    } catch (err) {
      throw new SmsDeliveryError(err instanceof Error ? err.name : "network error");
    }
    if (!response.ok) throw new SmsDeliveryError(`provider answered HTTP ${response.status}`);

    const body = (await response.json().catch(() => null)) as {
      return?: { status?: number };
    } | null;
    if (body?.return?.status !== 200) {
      throw new SmsDeliveryError(`provider status ${String(body?.return?.status)}`);
    }
  }
}
