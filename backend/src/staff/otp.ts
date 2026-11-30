import { createHmac, randomBytes } from "node:crypto";
import {
  createBase32Plugin,
  createCryptoPlugin,
  generateSecret as coreGenerateSecret,
} from "@otplib/core";
import { generate, verify } from "@otplib/totp";
import { TOTP } from "./staff.config";

/**
 * TOTP (RFC 6238) on `@otplib/totp`, the engine of `otplib`, wired to Node's own crypto and a small
 * RFC 4648 base32 codec. The umbrella `otplib` package would bring its default plugins, which depend on
 * ESM-only libraries that Jest (CommonJS) cannot load; supplying the two plugins ourselves keeps the same
 * verified TOTP code path in production and in tests, with nothing mocked.
 */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Encode(data: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of data) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(text: string): Uint8Array {
  const clean = text.toUpperCase().replace(/=+$/, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const index = ALPHABET.indexOf(ch);
    if (index === -1) throw new Error("Invalid base32 character");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Uint8Array.from(out);
}

const crypto = createCryptoPlugin({
  name: "node",
  hmac: (algorithm, key, data) => createHmac(algorithm, key).update(data).digest(),
  randomBytes: (length) => randomBytes(length),
});
const base32 = createBase32Plugin({ name: "rfc4648", encode: base32Encode, decode: base32Decode });

const common = { crypto, base32, period: TOTP.period, digits: TOTP.digits } as const;

/** 160 random bits as base32 (the size RFC 4226 recommends), what authenticator apps expect. */
export function newBase32Secret(): string {
  return coreGenerateSecret({ crypto, base32 });
}

/** The code an authenticator app shows for `secret` at `epochSeconds`. */
export function totpCode(secret: string, epochSeconds: number): Promise<string> {
  return generate({ ...common, secret, epoch: epochSeconds });
}

export type StepCheck = { valid: true; timeStep: number } | { valid: false };

/**
 * Checks `token` within `toleranceSeconds` of `epochSeconds`, refusing any time step at or before
 * `afterTimeStep` (the replay guard). The token comparison is constant time (inside otplib).
 */
export async function verifyTotp(options: {
  secret: string;
  token: string;
  epochSeconds: number;
  toleranceSeconds: number;
  afterTimeStep: number | null;
}): Promise<StepCheck> {
  const result = await verify({
    ...common,
    secret: options.secret,
    token: options.token,
    epoch: options.epochSeconds,
    epochTolerance: options.toleranceSeconds,
    ...(options.afterTimeStep !== null ? { afterTimeStep: options.afterTimeStep } : {}),
  });
  return result.valid ? { valid: true, timeStep: result.timeStep } : { valid: false };
}

/** The `otpauth://` URI authenticator apps scan from a QR code. */
export function otpauthUri(secret: string, label: string, issuer: string): string {
  const query = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: String(TOTP.digits),
    period: String(TOTP.period),
  });
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(label)}?${query.toString().replaceAll("+", "%20")}`;
}
