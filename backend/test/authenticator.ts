import { createHash, generateKeyPairSync, sign, randomBytes, type KeyObject } from "node:crypto";

/**
 * A software WebAuthn authenticator for tests: an ES256 key pair per credential, "none" attestation,
 * and the same JSON a browser's `startRegistration` / `startAuthentication` return. It signs exactly what
 * a real authenticator signs, so the server's verification is exercised for real, not mocked.
 */

// ---- minimal CBOR (maps, byte strings, text, small integers), enough for attestation objects --------

function head(major: number, value: number): Buffer {
  if (value < 24) return Buffer.from([(major << 5) | value]);
  if (value < 256) return Buffer.from([(major << 5) | 24, value]);
  const b = Buffer.alloc(3);
  b[0] = (major << 5) | 25;
  b.writeUInt16BE(value, 1);
  return b;
}

type Cbor = number | string | Buffer | Map<Cbor, Cbor>;

function cbor(value: Cbor): Buffer {
  if (typeof value === "number") {
    return value >= 0 ? head(0, value) : head(1, -1 - value);
  }
  if (typeof value === "string") {
    const bytes = Buffer.from(value, "utf8");
    return Buffer.concat([head(3, bytes.length), bytes]);
  }
  if (Buffer.isBuffer(value)) return Buffer.concat([head(2, value.length), value]);
  const parts: Buffer[] = [head(5, value.size)];
  for (const [k, v] of value) parts.push(cbor(k), cbor(v));
  return Buffer.concat(parts);
}

const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest();
const b64u = (data: Buffer) => data.toString("base64url");

interface Credential {
  id: Buffer;
  privateKey: KeyObject;
  publicJwk: { x: string; y: string };
  userHandle: Buffer;
  rpId: string;
  counter: number;
}

export interface AuthenticatorOptions {
  /** The browser origin reported in clientDataJSON. */
  origin: string;
  /** Whether the device verified the person (PIN, fingerprint). A real one almost always does. */
  userVerified?: boolean;
  /** Report this counter on every assertion (synced passkeys always report 0). Default: count up. */
  fixedCounter?: number;
}

export class SoftAuthenticator {
  private readonly credentials = new Map<string, Credential>();

  constructor(private readonly options: AuthenticatorOptions) {}

  get credentialIds(): string[] {
    return [...this.credentials.keys()];
  }

  /** What `startRegistration(optionsJSON)` returns. */
  create(optionsJSON: {
    challenge: string;
    rp: { id?: string };
    user: { id: string };
    excludeCredentials?: Array<{ id: string }>;
  }) {
    const rpId = optionsJSON.rp.id ?? "localhost";
    for (const excluded of optionsJSON.excludeCredentials ?? []) {
      if (this.credentials.has(excluded.id))
        throw new Error("InvalidStateError: already registered");
    }
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const jwk = publicKey.export({ format: "jwk" }) as { x: string; y: string };
    const id = randomBytes(32);
    const credential: Credential = {
      id,
      privateKey,
      publicJwk: jwk,
      userHandle: Buffer.from(optionsJSON.user.id, "base64url"),
      rpId,
      counter: 0,
    };
    this.credentials.set(b64u(id), credential);

    const cose = new Map<Cbor, Cbor>([
      [1, 2], // kty: EC2
      [3, -7], // alg: ES256
      [-1, 1], // crv: P-256
      [-2, Buffer.from(jwk.x, "base64url")],
      [-3, Buffer.from(jwk.y, "base64url")],
    ]);
    const credIdLength = Buffer.alloc(2);
    credIdLength.writeUInt16BE(id.length);
    const counter = Buffer.alloc(4);
    const authData = Buffer.concat([
      sha256(rpId),
      Buffer.from([this.flags(true)]),
      counter,
      Buffer.alloc(16), // aaguid: none
      credIdLength,
      id,
      cbor(cose),
    ]);
    const attestationObject = cbor(
      new Map<Cbor, Cbor>([
        ["fmt", "none"],
        ["attStmt", new Map()],
        ["authData", authData],
      ]),
    );
    return {
      id: b64u(id),
      rawId: b64u(id),
      type: "public-key" as const,
      response: {
        clientDataJSON: this.clientData("webauthn.create", optionsJSON.challenge),
        attestationObject: b64u(attestationObject),
        transports: ["internal"],
      },
      clientExtensionResults: {},
    };
  }

  /** What `startAuthentication(optionsJSON)` returns. Picks the first credential it holds unless told. */
  get(
    optionsJSON: { challenge: string; rpId?: string; allowCredentials?: Array<{ id: string }> },
    pick?: string,
  ) {
    const allowed = optionsJSON.allowCredentials?.map((c) => c.id);
    const candidates = [...this.credentials.entries()].filter(
      ([id]) =>
        (allowed === undefined || allowed.includes(id)) && (pick === undefined || id === pick),
    );
    const found = candidates[0];
    if (!found) throw new Error("NotAllowedError: no matching credential");
    const [idText, credential] = found;
    credential.counter =
      this.options.fixedCounter !== undefined ? this.options.fixedCounter : credential.counter + 1;

    const counter = Buffer.alloc(4);
    counter.writeUInt32BE(credential.counter);
    const authData = Buffer.concat([
      sha256(optionsJSON.rpId ?? credential.rpId),
      Buffer.from([this.flags(false)]),
      counter,
    ]);
    const clientDataJSON = this.clientData("webauthn.get", optionsJSON.challenge);
    const signature = sign(
      "sha256",
      Buffer.concat([authData, sha256(Buffer.from(clientDataJSON, "base64url"))]),
      credential.privateKey,
    );
    return {
      id: idText,
      rawId: idText,
      type: "public-key" as const,
      response: {
        clientDataJSON,
        authenticatorData: b64u(authData),
        signature: b64u(signature),
        // A resident credential names its user; a credential picked from an allow list may too.
        userHandle: b64u(credential.userHandle),
      },
      clientExtensionResults: {},
    };
  }

  private flags(attested: boolean): number {
    const UP = 0x01;
    const UV = 0x04;
    const AT = 0x40;
    return UP | (this.options.userVerified === false ? 0 : UV) | (attested ? AT : 0);
  }

  private clientData(type: string, challenge: string): string {
    return b64u(
      Buffer.from(
        JSON.stringify({ type, challenge, origin: this.options.origin, crossOrigin: false }),
      ),
    );
  }
}
