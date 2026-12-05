import { loadEnv, webauthnConfig } from "../config/env";
import { platformConfig } from "../platform/platform.config";
import { maskPhone, normalizeIranMobile, toAsciiDigits } from "./phone";
import { ipHint } from "./session.service";
import { KavenegarSmsSender, SmsDeliveryError } from "./sms/sms-sender";

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: "postgres://u:p@localhost:5432/x_test",
  REDIS_URL: "redis://localhost:6379",
  CLIENT_ORIGIN: "http://localhost:3100",
  COOKIE_SECRET: "unit-test-cookie-secret-unit-test-cookie-secret",
  ENCRYPTION_KEY: "0123456789abcdef".repeat(4),
};

describe("normalizeIranMobile", () => {
  it.each([
    ["09121234567", "+989121234567"],
    ["9121234567", "+989121234567"],
    ["989121234567", "+989121234567"],
    ["+989121234567", "+989121234567"],
    ["00989121234567", "+989121234567"],
    ["+98 912 123 4567", "+989121234567"],
    ["0912-123-4567", "+989121234567"],
    ["(0912) 123 4567", "+989121234567"],
    ["۰۹۱۲۱۲۳۴۵۶۷", "+989121234567"],
    ["٠٩١٢١٢٣٤٥٦٧", "+989121234567"],
    ["‏09121234567‌", "+989121234567"],
  ])("accepts %s", (input, expected) => {
    expect(normalizeIranMobile(input)).toBe(expected);
  });

  it.each([
    "",
    "0912123456", // one digit short
    "091212345678", // one too many
    "02112345678", // landline
    "+14155550123", // foreign
    "+9809121234567",
    "0912123456a",
    "abc",
    "0912 123 45 67 89",
  ])("rejects %j", (input) => {
    expect(normalizeIranMobile(input)).toBeNull();
  });

  it("converts Persian and Arabic-Indic digits only", () => {
    expect(toAsciiDigits("۰۱۲۳۴۵۶۷۸۹ ٠١٢٣٤٥٦٧٨٩ 0-9 a")).toBe("0123456789 0123456789 0-9 a");
  });

  it("masks a number for display", () => {
    expect(maskPhone("+989121234567")).toBe("0912***4567");
  });
});

describe("ipHint", () => {
  it("keeps a coarse prefix only", () => {
    expect(ipHint("5.113.20.7")).toBe("5.113.x.x");
    expect(ipHint("::ffff:5.113.20.7")).toBe("5.113.x.x");
    expect(ipHint("2a01:4f8:1c1b::1")).toBe("2a01:4f8::x");
    expect(ipHint(undefined)).toBeNull();
    expect(ipHint("")).toBeNull();
  });
});

describe("environment rules for the SMS provider", () => {
  it("defaults to the fake outside production", () => {
    expect(loadEnv(baseEnv).SMS_PROVIDER).toBe("fake");
  });

  it("refuses the fake in production", () => {
    expect(() => loadEnv({ ...baseEnv, NODE_ENV: "production" })).toThrow(/SMS_PROVIDER=fake/);
  });

  it("needs a key and a template for Kavenegar", () => {
    expect(() => loadEnv({ ...baseEnv, SMS_PROVIDER: "kavenegar" })).toThrow(/KAVENEGAR_API_KEY/);
    expect(
      loadEnv({
        ...baseEnv,
        NODE_ENV: "production",
        KYC_PROVIDER: "none",
        PSP_PROVIDER: "zarinpal",
        ZARINPAL_MERCHANT_ID: "00000000-0000-4000-8000-000000000000",
        PSP_CALLBACK_BASE_URL: "https://api.example.ir",
        SMS_PROVIDER: "kavenegar",
        KAVENEGAR_API_KEY: "k",
        KAVENEGAR_OTP_TEMPLATE: "otp",
      }).SMS_PROVIDER,
    ).toBe("kavenegar");
  });
});

describe("environment rules for WebAuthn", () => {
  it("derives the relying party from the client origin", () => {
    expect(webauthnConfig(loadEnv(baseEnv))).toEqual({
      rpId: "localhost",
      rpName: "Kif",
      origin: "http://localhost:3100",
    });
    expect(
      webauthnConfig(loadEnv({ ...baseEnv, CLIENT_ORIGIN: "https://app.example.ir" })).rpId,
    ).toBe("app.example.ir");
  });

  it("accepts a parent domain as the relying party id, and nothing else", () => {
    const https = { ...baseEnv, CLIENT_ORIGIN: "https://app.example.ir" };
    expect(loadEnv({ ...https, WEBAUTHN_RP_ID: "example.ir" }).WEBAUTHN_RP_ID).toBe("example.ir");
    expect(() => loadEnv({ ...https, WEBAUTHN_RP_ID: "other.ir" })).toThrow(/WEBAUTHN_RP_ID/);
    // "notexample.ir" ends with "example.ir" but is not a parent domain.
    expect(() => loadEnv({ ...https, WEBAUTHN_RP_ID: "ample.ir" })).toThrow(/WEBAUTHN_RP_ID/);
  });

  it("needs https unless the origin is localhost", () => {
    expect(() => loadEnv({ ...baseEnv, CLIENT_ORIGIN: "http://app.example.ir" })).toThrow(/https/);
    expect(() => loadEnv({ ...baseEnv, WEBAUTHN_ORIGIN: "http://192.168.1.4:3100" })).toThrow(
      /https/,
    );
  });
});

describe("KavenegarSmsSender", () => {
  const SECRET_KEY = "super-secret-api-key";
  const sender = new KavenegarSmsSender(
    platformConfig(
      "public",
      loadEnv({
        ...baseEnv,
        SMS_PROVIDER: "kavenegar",
        KAVENEGAR_API_KEY: SECRET_KEY,
        KAVENEGAR_OTP_TEMPLATE: "kif-otp",
      }),
    ),
  );
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  const respond = (status: number, body: unknown) => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    globalThis.fetch = ((url: string, init: RequestInit) => {
      calls.push({ url, init });
      return Promise.resolve(new Response(JSON.stringify(body), { status }));
    }) as typeof fetch;
    return calls;
  };

  it("posts the template, the local-format receptor and the code in the body, not the URL", async () => {
    const calls = respond(200, { return: { status: 200 } });
    await sender.sendOtp("+989121234567", "482913");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`https://api.kavenegar.com/v1/${SECRET_KEY}/verify/lookup.json`);
    expect(calls[0]?.init.method).toBe("POST");
    const body = String(calls[0]?.init.body);
    expect(new URLSearchParams(body).get("receptor")).toBe("09121234567");
    expect(new URLSearchParams(body).get("token")).toBe("482913");
    expect(new URLSearchParams(body).get("template")).toBe("kif-otp");
    expect(calls[0]?.url).not.toContain("482913");
    expect(calls[0]?.url).not.toContain("0912");
  });

  it("reports a refusal without the key, the number or the code", async () => {
    respond(412, { return: { status: 412, message: "bad template" } });
    const err = await sender.sendOtp("+989121234567", "482913").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SmsDeliveryError);
    const text = String((err as Error).message);
    expect(text).not.toContain(SECRET_KEY);
    expect(text).not.toContain("482913");
    expect(text).not.toContain("0912");
  });

  it("treats a provider-level failure inside an HTTP 200 as a failure", async () => {
    respond(200, { return: { status: 424 } });
    await expect(sender.sendOtp("+989121234567", "482913")).rejects.toBeInstanceOf(
      SmsDeliveryError,
    );
  });

  it("reports a network error without its details", async () => {
    globalThis.fetch = (() =>
      Promise.reject(
        new TypeError(`connect failed https://api.kavenegar.com/v1/${SECRET_KEY}/x`),
      )) as typeof fetch;
    const err = await sender.sendOtp("+989121234567", "482913").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SmsDeliveryError);
    expect(String((err as Error).message)).not.toContain(SECRET_KEY);
  });
});
