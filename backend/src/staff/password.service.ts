import { randomBytes } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { Injectable } from "@nestjs/common";
import { DomainError } from "../platform/errors/domain-error";
import { isBreached } from "./breached-passwords";
import { PASSWORD } from "./staff.config";

export type PasswordProblem =
  "too_short" | "too_long" | "breached" | "too_simple" | "contains_identity" | "same_as_current";

/**
 * The password policy (length over composition rules, as NIST 800-63B advises): 12 to 128 characters, not
 * on the local breach list, not a single repeated character or a short cycle, and not built from the
 * member's own login or name. Returns the first problem, or null when the password is acceptable.
 */
export function passwordProblem(
  password: string,
  identity: { login?: string; fullName?: string } = {},
): PasswordProblem | null {
  const chars = [...password];
  if (chars.length < PASSWORD.minLength) return "too_short";
  if (chars.length > PASSWORD.maxLength) return "too_long";
  if (isBreached(password)) return "breached";
  if (new Set(chars).size < 5) return "too_simple";
  const lower = password.toLowerCase();
  const local = identity.login?.split("@")[0]?.toLowerCase();
  if (local && local.length >= 4 && lower.includes(local)) return "contains_identity";
  for (const part of (identity.fullName ?? "").toLowerCase().split(/\s+/)) {
    if (part.length >= 4 && lower.includes(part)) return "contains_identity";
  }
  return null;
}

/**
 * Argon2id with the library defaults (19 MiB, 2 passes, 1 lane: the OWASP minimum for Argon2id). The hash
 * is a self-describing PHC string, so the parameters can be raised later and old hashes still verify.
 */
@Injectable()
export class PasswordService {
  /** A hash of a random value, verified when the login is unknown so unknown and known names cost the same. */
  private dummy: Promise<string> | undefined;

  hash(password: string): Promise<string> {
    return hash(password);
  }

  async verify(storedHash: string, password: string): Promise<boolean> {
    try {
      return await verify(storedHash, password);
    } catch {
      return false;
    }
  }

  /** Spends the time of a real verification and returns false. */
  async verifyDummy(password: string): Promise<false> {
    this.dummy ??= hash(randomBytes(16).toString("hex"));
    await verify(await this.dummy, password).catch(() => false);
    return false;
  }

  /** Throws `PASSWORD_POLICY` (reason in `params.reason`, never the password) or returns. */
  assertAcceptable(password: string, identity: { login?: string; fullName?: string } = {}): void {
    const reason = passwordProblem(password, identity);
    if (reason) throw new DomainError("PASSWORD_POLICY", undefined, { reason });
  }
}
