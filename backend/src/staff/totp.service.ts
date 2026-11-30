import { randomInt } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { Clock } from "../platform/clock/clock";
import { CryptoService } from "../platform/crypto/crypto.service";
import { newBase32Secret, otpauthUri, verifyTotp } from "./otp";
import { RECOVERY_CODES, TOTP } from "./staff.config";

/** The AAD that ties a sealed TOTP secret to its owner, so it cannot be moved to another row. */
const secretContext = (staffId: string) => `staff_users.totp_secret:${staffId}`;

/** Crockford-like alphabet without look-alikes: recovery codes are typed by a person under stress. */
const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

const RECOVERY_CODE_LENGTH = 10;

/** `abcde-fghjk`: 10 characters of ~4.95 bits each (about 50 bits), drawn without modulo bias. */
export function formatRecoveryCode(): string {
  const chars = Array.from(
    { length: RECOVERY_CODE_LENGTH },
    () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
  ).join("");
  return `${chars.slice(0, 5)}-${chars.slice(5)}`;
}

/** Lower-case, no spaces, hyphen in the middle; null when it cannot be a recovery code. */
export function normaliseRecoveryCode(input: string): string | null {
  const bare = input.toLowerCase().replace(/[\s-]/g, "");
  if (bare.length !== RECOVERY_CODE_LENGTH) return null;
  for (const ch of bare) if (!CODE_ALPHABET.includes(ch)) return null;
  return `${bare.slice(0, 5)}-${bare.slice(5)}`;
}

export type TotpCheck = { valid: true; step: number } | { valid: false };

/**
 * TOTP (RFC 6238, SHA-1, 6 digits, 30 s: what every authenticator app supports) over `@otplib/totp` (see `otp.ts`). The secret is
 * stored sealed with AES-256-GCM. The replay guard is the caller's: a code is accepted only for a time step
 * greater than the last accepted one (`afterTimeStep`), which `StaffAuthService` persists atomically.
 */
@Injectable()
export class TotpService {
  constructor(
    @Inject(CryptoService) private readonly crypto: CryptoService,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  newSecret(): string {
    return newBase32Secret();
  }

  uri(secret: string, login: string): string {
    return otpauthUri(secret, login, TOTP.issuer);
  }

  seal(staffId: string, secret: string): string {
    return this.crypto.encrypt(secret, secretContext(staffId));
  }

  open(staffId: string, sealed: string): string {
    return this.crypto.decrypt(sealed, secretContext(staffId));
  }

  /** Checks a 6-digit code for a base32 secret, refusing any step at or before `afterStep`. */
  async check(secret: string, code: string, afterStep: number | null): Promise<TotpCheck> {
    if (!/^\d{6}$/.test(code)) return { valid: false };
    const result = await verifyTotp({
      secret,
      token: code,
      epochSeconds: Math.floor(this.clock.now().getTime() / 1000),
      toleranceSeconds: TOTP.toleranceSeconds,
      afterTimeStep: afterStep,
    });
    return result.valid ? { valid: true, step: result.timeStep } : { valid: false };
  }

  /** The keyed hash stored for a recovery code (`staff_recovery_codes.code_hash`). */
  hashRecoveryCode(code: string): string {
    return this.crypto.hmac("staff-recovery-code", code);
  }

  newRecoveryCodes(): string[] {
    const codes = new Set<string>();
    while (codes.size < RECOVERY_CODES.count) codes.add(formatRecoveryCode());
    return [...codes];
  }
}
