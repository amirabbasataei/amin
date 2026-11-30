import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { DomainError } from "../platform/errors/domain-error";
import { KV_STORE, type KvStore } from "../platform/kv/kv";
import { PLATFORM_CONFIG, type PlatformConfig } from "../platform/platform.config";
import { OTP } from "./identity.config";
import { SmsDeliveryError, SmsSender } from "./sms/sms-sender";

export interface OtpIssued {
  expiresInSeconds: number;
  resendAfterSeconds: number;
}

const seconds = (ms: number) => Math.max(1, Math.ceil(ms / 1000));

/**
 * One-time codes for sign-in. State lives in the key-value store with a TTL on every key:
 *   otp:code:<p>  the HMAC of the live code (never the code), 2 minutes
 *   otp:att:<p>   wrong guesses against that code
 *   otp:cool:<p>  resend cooldown
 *   otp:lock:<p>  lockout after too many wrong guesses
 * `<p>` is an HMAC of the phone number, so the store holds no numbers. A request never looks the user
 * up: the answer is the same whether or not an account exists, and so is the work done.
 */
@Injectable()
export class OtpService {
  constructor(
    @Inject(KV_STORE) private readonly kv: KvStore,
    @Inject(SmsSender) private readonly sms: SmsSender,
    @Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig,
  ) {}

  private mac(purpose: string, value: string): string {
    return createHmac("sha256", this.config.env.COOKIE_SECRET)
      .update(`${purpose}:${value}`)
      .digest("base64url");
  }

  private async limit(key: string, rule: { max: number; windowMs: number }): Promise<void> {
    const count = await this.kv.incr(key, rule.windowMs);
    if (count > rule.max) {
      const left = (await this.kv.ttlMs(key)) ?? rule.windowMs;
      throw new DomainError("RATE_LIMITED", undefined, { retryAfterSeconds: seconds(left) });
    }
  }

  private async assertNotLocked(phoneKey: string): Promise<void> {
    const left = await this.kv.ttlMs(`otp:lock:${phoneKey}`);
    if (left !== null) {
      throw new DomainError("OTP_LOCKED", undefined, { retryAfterSeconds: seconds(left) });
    }
  }

  /** Sends a new code. Throws `RATE_LIMITED`, `OTP_LOCKED` or `SMS_UNAVAILABLE`. */
  async request(phoneE164: string, clientIp: string): Promise<OtpIssued> {
    const p = this.mac("otp-phone", phoneE164);
    await this.assertNotLocked(p);

    const fresh = await this.kv.setNx(`otp:cool:${p}`, "1", OTP.resendCooldownMs);
    if (!fresh) {
      const left = (await this.kv.ttlMs(`otp:cool:${p}`)) ?? OTP.resendCooldownMs;
      throw new DomainError("RATE_LIMITED", undefined, { retryAfterSeconds: seconds(left) });
    }
    await this.limit(`otp:rq:ip:${this.mac("otp-ip", clientIp)}`, OTP.ipRequests);
    await this.limit(`otp:rq:ph:${p}`, OTP.phoneRequests);

    const code = String(randomInt(0, 10 ** OTP.digits)).padStart(OTP.digits, "0");
    // A new code is a new secret: it starts with a clean attempt counter.
    await this.kv.del(`otp:att:${p}`);
    await this.kv.set(`otp:code:${p}`, this.codeHash(p, code), OTP.ttlMs);
    try {
      await this.sms.sendOtp(phoneE164, code);
    } catch (err) {
      // Nothing was delivered: the user must be able to try again at once.
      await this.kv.del(`otp:code:${p}`, `otp:cool:${p}`);
      if (err instanceof SmsDeliveryError) throw new DomainError("SMS_UNAVAILABLE");
      throw err;
    }
    return {
      expiresInSeconds: seconds(OTP.ttlMs),
      resendAfterSeconds: seconds(OTP.resendCooldownMs),
    };
  }

  /**
   * Checks a code and consumes it. Throws `OTP_INVALID` (wrong, expired or never sent: the caller cannot
   * tell which), `OTP_LOCKED` (the fifth wrong guess, or any attempt during the lockout) or `RATE_LIMITED`.
   * The attempt counter is incremented before the comparison, so parallel guesses still get five in total.
   */
  async verify(phoneE164: string, code: string, clientIp: string): Promise<void> {
    await this.limit(`otp:vf:ip:${this.mac("otp-ip", clientIp)}`, OTP.ipVerifies);

    const p = this.mac("otp-phone", phoneE164);
    await this.assertNotLocked(p);

    const stored = await this.kv.get(`otp:code:${p}`);
    if (stored === null) throw new DomainError("OTP_INVALID");

    const attempt = await this.kv.incr(`otp:att:${p}`, OTP.ttlMs);
    if (attempt > OTP.maxAttempts) throw await this.lock(p);

    const given = Buffer.from(this.codeHash(p, code));
    const expected = Buffer.from(stored);
    const matches = given.length === expected.length && timingSafeEqual(given, expected);
    if (!matches) {
      if (attempt >= OTP.maxAttempts) throw await this.lock(p);
      throw new DomainError("OTP_INVALID", undefined, { attemptsLeft: OTP.maxAttempts - attempt });
    }

    // Single use: of two parallel requests with the right code, exactly one deletes it.
    if ((await this.kv.del(`otp:code:${p}`)) !== 1) throw new DomainError("OTP_INVALID");
    await this.kv.del(`otp:att:${p}`);
  }

  private async lock(phoneKey: string): Promise<DomainError> {
    await this.kv.set(`otp:lock:${phoneKey}`, "1", OTP.lockoutMs);
    await this.kv.del(`otp:code:${phoneKey}`, `otp:att:${phoneKey}`);
    return new DomainError("OTP_LOCKED", undefined, {
      retryAfterSeconds: seconds(OTP.lockoutMs),
    });
  }

  private codeHash(phoneKey: string, code: string): string {
    return this.mac("otp-code", `${phoneKey}:${code}`);
  }
}
