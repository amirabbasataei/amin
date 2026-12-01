import { Inject, Injectable, SetMetadata } from "@nestjs/common";
import { Clock } from "../platform/clock/clock";
import { Db } from "../platform/db/db";
import { DomainError } from "../platform/errors/domain-error";
import { STEP_UP_META } from "../platform/http/decorators";
import { KV_STORE, type KvStore } from "../platform/kv/kv";
import { STEP_UP, type StepUpPurpose } from "./identity.config";

export type StepUpMethod = "otp" | "passkey";

/**
 * Marks a route as sensitive: the caller must have passed a fresh OTP or passkey check for this purpose
 * (`POST /auth/step-up/...`) in the last few minutes, otherwise the answer is `401 STEP_UP_REQUIRED` with
 * `params: { purpose, methods }`. `SessionGuard` enforces it, before validation and before an idempotent
 * replay, so a stored response is never handed out without the check.
 */
export const RequireStepUp = (purpose: StepUpPurpose) => SetMetadata(STEP_UP_META, purpose);

/**
 * Step-up state: a short-lived key per (session, purpose) in the key-value store. It is tied to the
 * session's public id, so it ends with the session's life in practice and never carries over to another
 * device. A grant for one purpose never satisfies another, and it is not extended by use.
 */
@Injectable()
export class StepUpService {
  constructor(
    @Inject(KV_STORE) private readonly kv: KvStore,
    @Inject(Db) private readonly db: Db,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  private key(sessionId: string, purpose: StepUpPurpose): string {
    return `stepup:${sessionId}:${purpose}`;
  }

  /** Opens the window. Returns when it closes. */
  async grant(sessionId: string, purpose: StepUpPurpose, method: StepUpMethod): Promise<Date> {
    await this.kv.set(this.key(sessionId, purpose), method, STEP_UP.windowMs);
    return new Date(this.clock.now().getTime() + STEP_UP.windowMs);
  }

  async isFresh(sessionId: string, purpose: StepUpPurpose): Promise<boolean> {
    return (await this.kv.get(this.key(sessionId, purpose))) !== null;
  }

  /** What the customer can use right now: a code to their phone always, a passkey if they have one. */
  async methods(userId: string): Promise<StepUpMethod[]> {
    const res = await this.db.query<{ n: string }>(
      "SELECT count(*) AS n FROM passkeys WHERE user_id = $1 AND revoked_at IS NULL",
      [userId],
    );
    return Number(res.rows[0]?.n ?? 0) > 0 ? ["passkey", "otp"] : ["otp"];
  }

  /** Throws `STEP_UP_REQUIRED` unless the window for `purpose` is open. */
  async require(
    auth: { userId: string; sessionId: string },
    purpose: StepUpPurpose,
  ): Promise<void> {
    if (await this.isFresh(auth.sessionId, purpose)) return;
    throw new DomainError("STEP_UP_REQUIRED", undefined, {
      purpose,
      methods: await this.methods(auth.userId),
    });
  }
}
