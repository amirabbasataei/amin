import { createHmac, randomBytes } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { webauthnConfig } from "../config/env";
import { AuditService } from "../audit/audit.service";
import { Clock } from "../platform/clock/clock";
import { Db } from "../platform/db/db";
import { DomainError } from "../platform/errors/domain-error";
import { KV_STORE, type KvStore } from "../platform/kv/kv";
import { PLATFORM_CONFIG, type PlatformConfig } from "../platform/platform.config";
import { PASSKEY } from "./identity.config";
import type { UserRow } from "./identity.service";

interface Origin {
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

type ChallengeKind = "register" | "login" | "step-up";

/** What the server remembers about a challenge it issued. Single use, 5 minutes. */
interface Challenge {
  kind: ChallengeKind;
  challenge: string;
  /** Registration and step-up: the customer it was issued to. */
  userId?: string;
  /** Step-up: the session it was issued to (a challenge cannot be carried to another device). */
  sessionId?: string;
}

interface PasskeyRow {
  id: string;
  user_id: string;
  credential_id: string;
  public_key: Buffer;
  counter: string;
  transports: string[];
  device_type: "singleDevice" | "multiDevice";
  backed_up: boolean;
  name: string;
  created_at: Date;
  last_used_at: Date | null;
}

export interface PasskeyView {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
  deviceType: "singleDevice" | "multiDevice";
  backedUp: boolean;
}

const COLUMNS =
  "id, user_id, credential_id, public_key, counter, transports, device_type, backed_up, name, created_at, last_used_at";

const toView = (row: PasskeyRow): PasskeyView => ({
  id: row.id,
  name: row.name,
  createdAt: row.created_at.toISOString(),
  lastUsedAt: row.last_used_at ? row.last_used_at.toISOString() : null,
  deviceType: row.device_type,
  backedUp: row.backed_up,
});

/**
 * WebAuthn on the server (A7, A8). The browser never decides anything: the challenge is made here, kept
 * in the key-value store for 5 minutes and consumed on first use, the signature is checked against the
 * stored public key, the origin and relying-party id come from the environment, user verification is
 * required, and a signature counter that does not move forward is refused.
 *
 * Sign-in is usernameless: the options carry no credential list, the authenticator offers its resident
 * credential and the response names the user (`userHandle` = the user's id, which must match the row the
 * credential id points to).
 */
@Injectable()
export class PasskeyService {
  private readonly rp: { rpId: string; rpName: string; origin: string };

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(KV_STORE) private readonly kv: KvStore,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig,
  ) {
    this.rp = webauthnConfig(config.env);
  }

  // ---- challenge store --------------------------------------------------------------------------

  private async issue(entry: Challenge): Promise<string> {
    const id = randomBytes(24).toString("base64url");
    await this.kv.set(`pk:chal:${id}`, JSON.stringify(entry), PASSKEY.challengeTtlMs);
    return id;
  }

  /** Reads and burns the challenge: of two parallel uses, exactly one gets it. */
  private async consume(id: string, kind: ChallengeKind): Promise<Challenge> {
    const key = `pk:chal:${id}`;
    const raw = await this.kv.get(key);
    if (raw === null || (await this.kv.del(key)) !== 1) throw new DomainError("PASSKEY_INVALID");
    const entry = JSON.parse(raw) as Challenge;
    if (entry.kind !== kind) throw new DomainError("PASSKEY_INVALID");
    return entry;
  }

  private async limitByIp(bucket: string, ip: string): Promise<void> {
    const who = createHmac("sha256", this.config.env.COOKIE_SECRET)
      .update(`pk-ip:${ip}`)
      .digest("base64url");
    const rule = PASSKEY.ipLoginAttempts;
    const count = await this.kv.incr(`pk:rl:${bucket}:${who}`, rule.windowMs);
    if (count > rule.max) {
      const left = (await this.kv.ttlMs(`pk:rl:${bucket}:${who}`)) ?? rule.windowMs;
      throw new DomainError("RATE_LIMITED", undefined, {
        retryAfterSeconds: Math.max(1, Math.ceil(left / 1000)),
      });
    }
  }

  // ---- reads ------------------------------------------------------------------------------------

  private async liveRows(userId: string): Promise<PasskeyRow[]> {
    const res = await this.db.query<PasskeyRow>(
      `SELECT ${COLUMNS} FROM passkeys WHERE user_id = $1 AND revoked_at IS NULL ORDER BY created_at`,
      [userId],
    );
    return res.rows;
  }

  async list(userId: string): Promise<PasskeyView[]> {
    return (await this.liveRows(userId)).map(toView);
  }

  // ---- registration (behind step-up "passkey") --------------------------------------------------

  async registrationOptions(user: UserRow) {
    const existing = await this.liveRows(user.id);
    if (existing.length >= PASSKEY.maxPerUser) throw new DomainError("PASSKEY_LIMIT");
    const options = await generateRegistrationOptions({
      rpID: this.rp.rpId,
      rpName: this.rp.rpName,
      userID: Buffer.from(user.id, "utf8"),
      userName: user.phone_e164,
      userDisplayName: user.full_name ?? user.phone_e164,
      attestationType: "none",
      excludeCredentials: existing.map((p) => ({ id: p.credential_id, transports: p.transports })),
      // A resident key so the passkey can sign in without typing a number; the device must verify the
      // person (PIN, fingerprint, face), not just their presence.
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    const challengeId = await this.issue({
      kind: "register",
      challenge: options.challenge,
      userId: user.id,
    });
    return { challengeId, options };
  }

  async register(
    user: UserRow,
    input: { challengeId: string; credential: RegistrationResponseJSON; name?: string },
    origin: Origin,
  ): Promise<PasskeyView> {
    const entry = await this.consume(input.challengeId, "register");
    if (entry.userId !== user.id) throw new DomainError("PASSKEY_INVALID");

    let verified;
    try {
      verified = await verifyRegistrationResponse({
        response: input.credential,
        expectedChallenge: entry.challenge,
        expectedOrigin: this.rp.origin,
        expectedRPID: this.rp.rpId,
        requireUserVerification: true,
      });
    } catch {
      throw new DomainError("PASSKEY_INVALID");
    }
    if (!verified.verified) throw new DomainError("PASSKEY_INVALID");
    const { credential, credentialDeviceType, credentialBackedUp } = verified.registrationInfo;

    const row = await this.db.withTransaction(async (tx) => {
      const live = await tx.query<{ n: string }>(
        "SELECT count(*) AS n FROM passkeys WHERE user_id = $1 AND revoked_at IS NULL",
        [user.id],
      );
      if (Number(live.rows[0]?.n ?? 0) >= PASSKEY.maxPerUser)
        throw new DomainError("PASSKEY_LIMIT");
      const inserted = await tx.query<PasskeyRow>(
        `INSERT INTO passkeys
           (user_id, credential_id, public_key, counter, transports, device_type, backed_up, name, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (credential_id) DO NOTHING
         RETURNING ${COLUMNS}`,
        [
          user.id,
          credential.id,
          Buffer.from(credential.publicKey),
          credential.counter,
          credential.transports ?? input.credential.response.transports ?? [],
          credentialDeviceType,
          credentialBackedUp,
          input.name ?? "Passkey",
          this.clock.now(),
        ],
      );
      const created = inserted.rows[0];
      if (!created) throw new DomainError("CONFLICT");
      await this.audit.record(
        {
          actor: { kind: "user", id: user.id },
          action: "passkey.registered",
          target: { kind: "passkey", id: created.id },
          after: { deviceType: credentialDeviceType, backedUp: credentialBackedUp },
          ip: origin.ip,
          userAgent: origin.userAgent,
          requestId: origin.requestId,
        },
        tx,
      );
      return created;
    });
    return toView(row);
  }

  /** Revokes one of the caller's own passkeys. `NOT_FOUND` for anyone else's or an unknown id. */
  async revoke(userId: string, passkeyId: string, origin: Origin): Promise<void> {
    await this.db.withTransaction(async (tx) => {
      const res = await tx.query(
        `UPDATE passkeys SET revoked_at = $3
         WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`,
        [passkeyId, userId, this.clock.now()],
      );
      if (res.rowCount !== 1) throw new DomainError("NOT_FOUND");
      await this.audit.record(
        {
          actor: { kind: "user", id: userId },
          action: "passkey.revoked",
          target: { kind: "passkey", id: passkeyId },
          ip: origin.ip,
          userAgent: origin.userAgent,
          requestId: origin.requestId,
        },
        tx,
      );
    });
  }

  // ---- sign-in (public) -------------------------------------------------------------------------

  async loginOptions(clientIp: string) {
    await this.limitByIp("opt", clientIp);
    const options = await generateAuthenticationOptions({
      rpID: this.rp.rpId,
      userVerification: "required",
    });
    const challengeId = await this.issue({ kind: "login", challenge: options.challenge });
    return { challengeId, options };
  }

  /** Checks a passkey sign-in and returns the customer it belongs to. The caller starts the session. */
  async verifyLogin(
    input: { challengeId: string; credential: AuthenticationResponseJSON },
    clientIp: string,
  ): Promise<{ userId: string }> {
    await this.limitByIp("vf", clientIp);
    const entry = await this.consume(input.challengeId, "login");
    const row = await this.rowByCredential(input.credential.id);
    if (!row) throw new DomainError("PASSKEY_INVALID");
    this.assertHandleMatches(input.credential, row.user_id);
    await this.verifyAssertion(input.credential, entry.challenge, row);
    return { userId: row.user_id };
  }

  // ---- step-up (session) ------------------------------------------------------------------------

  async stepUpOptions(auth: { userId: string; sessionId: string }) {
    const rows = await this.liveRows(auth.userId);
    if (rows.length === 0) throw new DomainError("PASSKEY_INVALID");
    const options = await generateAuthenticationOptions({
      rpID: this.rp.rpId,
      userVerification: "required",
      allowCredentials: rows.map((p) => ({ id: p.credential_id, transports: p.transports })),
    });
    const challengeId = await this.issue({
      kind: "step-up",
      challenge: options.challenge,
      userId: auth.userId,
      sessionId: auth.sessionId,
    });
    return { challengeId, options };
  }

  async verifyStepUp(
    auth: { userId: string; sessionId: string },
    input: { challengeId: string; credential: AuthenticationResponseJSON },
  ): Promise<void> {
    const failKey = `pk:stepfail:${auth.sessionId}`;
    const rule = PASSKEY.stepUpFailures;
    if (Number((await this.kv.get(failKey)) ?? 0) >= rule.max) {
      const left = (await this.kv.ttlMs(failKey)) ?? rule.windowMs;
      throw new DomainError("RATE_LIMITED", undefined, {
        retryAfterSeconds: Math.max(1, Math.ceil(left / 1000)),
      });
    }
    try {
      const entry = await this.consume(input.challengeId, "step-up");
      if (entry.userId !== auth.userId || entry.sessionId !== auth.sessionId) {
        throw new DomainError("PASSKEY_INVALID");
      }
      const row = await this.rowByCredential(input.credential.id);
      // Another customer's passkey is "not valid", exactly like an unknown one.
      if (!row || row.user_id !== auth.userId) throw new DomainError("PASSKEY_INVALID");
      await this.verifyAssertion(input.credential, entry.challenge, row);
    } catch (err) {
      await this.kv.incr(failKey, rule.windowMs);
      throw err;
    }
  }

  // ---- shared -----------------------------------------------------------------------------------

  private async rowByCredential(credentialId: string): Promise<PasskeyRow | null> {
    const res = await this.db.query<PasskeyRow>(
      `SELECT ${COLUMNS} FROM passkeys WHERE credential_id = $1 AND revoked_at IS NULL`,
      [credentialId],
    );
    return res.rows[0] ?? null;
  }

  /** A response that names a user must name the owner of the credential. */
  private assertHandleMatches(credential: AuthenticationResponseJSON, userId: string): void {
    const handle = credential.response.userHandle;
    if (handle === undefined) return;
    if (Buffer.from(handle, "base64url").toString("utf8") !== userId) {
      throw new DomainError("PASSKEY_INVALID");
    }
  }

  /** Checks the signature, origin, rpId and counter, then records the new counter. */
  private async verifyAssertion(
    credential: AuthenticationResponseJSON,
    expectedChallenge: string,
    row: PasskeyRow,
  ): Promise<void> {
    let verified;
    try {
      verified = await verifyAuthenticationResponse({
        response: credential,
        expectedChallenge,
        expectedOrigin: this.rp.origin,
        expectedRPID: this.rp.rpId,
        requireUserVerification: true,
        credential: {
          id: row.credential_id,
          publicKey: new Uint8Array(row.public_key),
          counter: Number(row.counter),
          transports: row.transports as never,
        },
      });
    } catch {
      throw new DomainError("PASSKEY_INVALID");
    }
    if (!verified.verified) throw new DomainError("PASSKEY_INVALID");

    // Never lower a counter that a parallel request already raised.
    await this.db.query(
      `UPDATE passkeys SET counter = GREATEST(counter, $2), backed_up = $3, last_used_at = $4
       WHERE id = $1`,
      [
        row.id,
        verified.authenticationInfo.newCounter,
        verified.authenticationInfo.credentialBackedUp,
        this.clock.now(),
      ],
    );
  }
}
