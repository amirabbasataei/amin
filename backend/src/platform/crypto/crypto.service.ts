import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { PLATFORM_CONFIG, type PlatformConfig } from "../platform.config";

const VERSION = "v1";
const IV_BYTES = 12;

/** `ENCRYPTION_KEY` is 32 random bytes as base64 (44 chars) or hex (64 chars). */
export function parseEncryptionKey(value: string): Buffer {
  const hex = /^[0-9a-fA-F]{64}$/.test(value);
  const key = Buffer.from(value, hex ? "hex" : "base64");
  if (key.length !== 32) {
    throw new Error("ENCRYPTION_KEY must be 32 bytes (64 hex characters or 44 base64 characters)");
  }
  return key;
}

/**
 * Authenticated encryption for secrets kept in the database (TOTP secrets): AES-256-GCM with a fresh
 * random IV per value. The `context` string is bound as additional authenticated data, so a ciphertext
 * copied into another row or column does not decrypt. Format: `v1:<iv>:<tag>:<ciphertext>` (base64url).
 * The version prefix leaves room for key rotation.
 *
 * Also derives keyed hashes (`hmac`) for high-entropy values we must look up, such as recovery codes.
 */
@Injectable()
export class CryptoService {
  private readonly key: Buffer;

  constructor(@Inject(PLATFORM_CONFIG) config: PlatformConfig) {
    this.key = parseEncryptionKey(config.env.ENCRYPTION_KEY);
  }

  encrypt(plaintext: string, context: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    cipher.setAAD(Buffer.from(context));
    const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    return [VERSION, iv, cipher.getAuthTag(), body]
      .map((p) => (typeof p === "string" ? p : p.toString("base64url")))
      .join(":");
  }

  /** Throws when the value was altered, belongs to another `context`, or was made with another key. */
  decrypt(sealed: string, context: string): string {
    const [version, iv, tag, body] = sealed.split(":");
    if (version !== VERSION || !iv || !tag || body === undefined) {
      throw new Error("Unrecognised ciphertext format");
    }
    const decipher = createDecipheriv("aes-256-gcm", this.key, Buffer.from(iv, "base64url"));
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(body, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  }

  /** Deterministic keyed hash, separated per `purpose`. Not for low-entropy input such as passwords. */
  hmac(purpose: string, value: string): string {
    return createHmac("sha256", this.key).update(`${purpose}:${value}`).digest("base64url");
  }
}
