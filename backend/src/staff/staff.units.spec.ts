import { totpCode } from "./otp";
import { parseCidrs } from "../admin/ip-allowlist";
import { FakeClock } from "../platform/clock/clock";
import { CryptoService, parseEncryptionKey } from "../platform/crypto/crypto.service";
import { loadEnv } from "../config/env";
import { platformConfig } from "../platform/platform.config";
import { isBreached } from "./breached-passwords";
import { PasswordService, passwordProblem } from "./password.service";
import { formatRecoveryCode, normaliseRecoveryCode, TotpService } from "./totp.service";

const KEY = "0123456789abcdef".repeat(4);

function crypto(key = KEY): CryptoService {
  const env = loadEnv({
    DATABASE_URL: "postgres://u:p@localhost/db_test",
    REDIS_URL: "redis://localhost:6379",
    CLIENT_ORIGIN: "http://localhost:3100",
    COOKIE_SECRET: "x".repeat(32),
    ENCRYPTION_KEY: key,
  });
  return new CryptoService(platformConfig("admin", env));
}

describe("ENCRYPTION_KEY", () => {
  it("accepts 32 bytes as hex or base64 and nothing else", () => {
    expect(parseEncryptionKey(KEY)).toHaveLength(32);
    expect(parseEncryptionKey(Buffer.alloc(32, 7).toString("base64"))).toHaveLength(32);
    expect(() => parseEncryptionKey("short")).toThrow();
    expect(() => parseEncryptionKey("a".repeat(63))).toThrow();
  });

  it("fails the boot when it is missing or malformed", () => {
    const base = {
      DATABASE_URL: "postgres://u:p@localhost/db",
      REDIS_URL: "redis://localhost:6379",
      CLIENT_ORIGIN: "http://localhost:3100",
      COOKIE_SECRET: "x".repeat(32),
    };
    expect(() => loadEnv(base)).toThrow(/ENCRYPTION_KEY/);
    expect(() => loadEnv({ ...base, ENCRYPTION_KEY: "nope" })).toThrow(/ENCRYPTION_KEY/);
    expect(() => loadEnv({ ...base, ENCRYPTION_KEY: KEY })).not.toThrow();
  });
});

describe("CryptoService (AES-256-GCM)", () => {
  it("round-trips, with a fresh IV every time", () => {
    const c = crypto();
    const a = c.encrypt("JBSWY3DPEHPK3PXP", "ctx");
    const b = c.encrypt("JBSWY3DPEHPK3PXP", "ctx");
    expect(a).toMatch(/^v1:/);
    expect(a).not.toBe(b);
    expect(a).not.toContain("JBSWY3DPEHPK3PXP");
    expect(c.decrypt(a, "ctx")).toBe("JBSWY3DPEHPK3PXP");
  });

  it("refuses a tampered value, another context and another key", () => {
    const c = crypto();
    const sealed = c.encrypt("secret", "staff:1");
    const parts = sealed.split(":");
    const flipped = [parts[0], parts[1], parts[2], `${parts[3]?.slice(0, -2)}AA`].join(":");
    expect(() => c.decrypt(flipped, "staff:1")).toThrow();
    expect(() => c.decrypt(sealed, "staff:2")).toThrow();
    expect(() => crypto("f".repeat(64)).decrypt(sealed, "staff:1")).toThrow();
    expect(() => c.decrypt("v9:a:b:c", "staff:1")).toThrow();
  });

  it("derives separate keyed hashes per purpose", () => {
    const c = crypto();
    expect(c.hmac("a", "x")).toBe(c.hmac("a", "x"));
    expect(c.hmac("a", "x")).not.toBe(c.hmac("b", "x"));
    expect(crypto("f".repeat(64)).hmac("a", "x")).not.toBe(c.hmac("a", "x"));
  });
});

describe("password policy", () => {
  const who = { login: "sara.ahmadi@example.org", fullName: "Sara Ahmadi" };

  it("wants 12 to 128 characters", () => {
    expect(passwordProblem("Abcdefgh-12", who)).toBe("too_short");
    expect(passwordProblem("Violet-Kettle-Moon-7", who)).toBeNull();
    expect(passwordProblem("a1-".repeat(50), who)).toBe("too_long");
  });

  it("counts characters, not bytes (Persian passwords are fine)", () => {
    expect(passwordProblem("کلمه-عبور-خیلی-امن-۱۲", who)).toBeNull();
    expect(passwordProblem("کلمه-عبور", who)).toBe("too_short");
  });

  it("refuses breached passwords and their leetspeak or decorated variants", () => {
    for (const pw of [
      "password1234",
      "Password123!!",
      "P@ssw0rd!!!!!",
      "qwertyuiop123",
      "iloveyou2024!!",
    ]) {
      expect(isBreached(pw)).toBe(true);
      expect(passwordProblem(pw)).toBe("breached");
    }
    expect(isBreached("Correct-Horse-Battery-9")).toBe(false);
  });

  it("refuses repeated characters and passwords built from the member's own name or login", () => {
    expect(passwordProblem("aaaaaaaaaaaaaa", who)).toBe("too_simple");
    expect(passwordProblem("ababababababab", who)).toBe("too_simple");
    expect(passwordProblem("my-sara.ahmadi-pass-9", who)).toBe("contains_identity");
    expect(passwordProblem("Ahmadi-is-my-name-77", who)).toBe("contains_identity");
  });
});

describe("PasswordService (Argon2id)", () => {
  const passwords = new PasswordService();

  it("hashes to a self-describing Argon2id string with a random salt", async () => {
    const a = await passwords.hash("Correct-Horse-Battery-9");
    const b = await passwords.hash("Correct-Horse-Battery-9");
    expect(a).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(a).not.toBe(b);
    expect(a).not.toContain("Correct-Horse");
  });

  it("verifies the right password only, and never throws on garbage", async () => {
    const hash = await passwords.hash("Correct-Horse-Battery-9");
    expect(await passwords.verify(hash, "Correct-Horse-Battery-9")).toBe(true);
    expect(await passwords.verify(hash, "correct-horse-battery-9")).toBe(false);
    expect(await passwords.verify("not a hash", "x")).toBe(false);
    expect(await passwords.verifyDummy("anything")).toBe(false);
  });

  it("reports the failed rule without echoing the password", () => {
    try {
      passwords.assertAcceptable("password1234");
      throw new Error("should have thrown");
    } catch (err) {
      expect(JSON.stringify(err)).not.toContain("password1234");
      expect((err as { code: string; params: object }).code).toBe("PASSWORD_POLICY");
      expect((err as { params: object }).params).toEqual({ reason: "breached" });
    }
  });
});

describe("TOTP and recovery codes", () => {
  const clock = new FakeClock("2026-06-01T08:00:00.000Z");
  const totp = new TotpService(crypto(), clock);
  const epoch = () => Math.floor(clock.now().getTime() / 1000);

  it("matches RFC 6238 and reports the time step", async () => {
    // RFC 6238 appendix B, SHA-1 secret "12345678901234567890" (base32 GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ):
    // at T = 59 s the 8-digit code is 94287082, so the 6-digit one is 287082 in step 1.
    clock.set(new Date(59_000));
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    expect(await totp.check(secret, "287082", null)).toEqual({ valid: true, step: 1 });
    clock.set("2026-06-01T08:00:00.000Z");
  });

  it("refuses a step at or before the last accepted one (replay), and wrong or malformed codes", async () => {
    const secret = totp.newSecret();
    const code = await totpCode(secret, epoch());
    const first = await totp.check(secret, code, null);
    expect(first.valid).toBe(true);
    const step = (first as { step: number }).step;
    expect(await totp.check(secret, code, step)).toEqual({ valid: false });
    expect(await totp.check(secret, code, step - 1)).toEqual({ valid: true, step });
    expect(await totp.check(secret, "12345", null)).toEqual({ valid: false });
    expect(await totp.check(secret, "abcdef", null)).toEqual({ valid: false });
  });

  it("accepts one step of clock drift either way, not two", async () => {
    const secret = totp.newSecret();
    for (const drift of [-30, 30]) {
      expect((await totp.check(secret, await totpCode(secret, epoch() + drift), null)).valid).toBe(
        true,
      );
    }
    for (const drift of [-90, 90]) {
      expect((await totp.check(secret, await totpCode(secret, epoch() + drift), null)).valid).toBe(
        false,
      );
    }
  });

  it("builds an otpauth URI for authenticator apps", () => {
    const uri = totp.uri("JBSWY3DPEHPK3PXP", "sara@example.org");
    expect(uri).toMatch(/^otpauth:\/\/totp\/Amin%20Admin:sara%40example\.org\?/);
    expect(uri).toContain("secret=JBSWY3DPEHPK3PXP");
    expect(uri).toContain("issuer=Amin%20Admin");
  });

  it("seals the secret to its member", () => {
    const sealed = totp.seal("staff-1", "JBSWY3DPEHPK3PXP");
    expect(totp.open("staff-1", sealed)).toBe("JBSWY3DPEHPK3PXP");
    expect(() => totp.open("staff-2", sealed)).toThrow();
  });

  it("generates ten distinct recovery codes without look-alike characters", () => {
    const codes = totp.newRecoveryCodes();
    expect(new Set(codes).size).toBe(10);
    for (const c of codes)
      expect(c).toMatch(/^[abcdefghjkmnpqrstuvwxyz2-9]{5}-[abcdefghjkmnpqrstuvwxyz2-9]{5}$/);
    expect(codes.join("")).not.toMatch(/[0o1li]/);
    expect(formatRecoveryCode()).not.toBe(formatRecoveryCode());
  });

  it("normalises how a person types a recovery code, and hashes it deterministically", () => {
    expect(normaliseRecoveryCode(" ABCDE fghjk ")).toBe("abcde-fghjk");
    expect(normaliseRecoveryCode("abcdefghjk")).toBe("abcde-fghjk");
    expect(normaliseRecoveryCode("abcde-fghj")).toBeNull();
    expect(normaliseRecoveryCode("abcde-fghj0")).toBeNull();
    expect(totp.hashRecoveryCode("abcde-fghjk")).toBe(totp.hashRecoveryCode("abcde-fghjk"));
    expect(totp.hashRecoveryCode("abcde-fghjk")).not.toContain("abcde");
  });
});

describe("ADMIN_ALLOWED_CIDRS", () => {
  it("allows everything when empty", () => {
    expect(parseCidrs("").allows("203.0.113.9")).toBe(true);
    expect(parseCidrs(" , ").entries).toEqual([]);
  });

  it("matches IPv4 ranges, single addresses, IPv6 ranges and IPv4-mapped addresses", () => {
    const list = parseCidrs("10.0.0.0/8, 192.168.1.5,fd00::/8");
    expect(list.allows("10.255.0.1")).toBe(true);
    expect(list.allows("11.0.0.1")).toBe(false);
    expect(list.allows("192.168.1.5")).toBe(true);
    expect(list.allows("192.168.1.6")).toBe(false);
    expect(list.allows("fd12:3456::1")).toBe(true);
    expect(list.allows("fe80::1")).toBe(false);
    expect(list.allows("::ffff:10.1.1.1")).toBe(true);
    expect(list.allows("garbage")).toBe(false);
  });

  it("refuses malformed entries so a typo cannot silently open or close the listener", () => {
    for (const bad of [
      "10.0.0.0/33",
      "10.0.0.0/x",
      "300.1.1.1",
      "fd00::/129",
      "hello",
      "10.0.0.0/",
    ]) {
      expect(() => parseCidrs(bad)).toThrow(/ADMIN_ALLOWED_CIDRS/);
    }
  });
});
