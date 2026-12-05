import { checkIban, ibanFromBban, maskIban, normalizeIban } from "../banking/iban";
import { loadEnv } from "../config/env";
import {
  isValidNationalId,
  maskNationalId,
  nationalIdCheckDigit,
  normalizeNationalId,
} from "./national-id";
import { normalizePersianName, ownerMatches } from "./persian-name";

const baseEnv = {
  DATABASE_URL: "postgres://x:y@localhost/z",
  REDIS_URL: "redis://localhost:6379",
  CLIENT_ORIGIN: "http://localhost:3100",
  COOKIE_SECRET: "x".repeat(32),
  ENCRYPTION_KEY: "0123456789abcdef".repeat(4),
};

describe("national ID", () => {
  it("accepts IDs whose check digit is right", () => {
    // 0013542419 is the widely used documentation example.
    expect(isValidNationalId("0013542419")).toBe(true);
    const nine = "123456789";
    expect(isValidNationalId(`${nine}${nationalIdCheckDigit(nine)}`)).toBe(true);
  });

  it("refuses a wrong check digit, repeated digits and wrong lengths", () => {
    expect(isValidNationalId("0013542418")).toBe(false);
    expect(isValidNationalId("1111111111")).toBe(false);
    expect(isValidNationalId("001354241")).toBe(false);
    expect(isValidNationalId("00135424190")).toBe(false);
    expect(isValidNationalId("00135424a9")).toBe(false);
  });

  it("normalises Persian and Arabic digits, spaces and dashes", () => {
    expect(normalizeNationalId("۰۰۱۳۵۴۲۴۱۹")).toBe("0013542419");
    expect(normalizeNationalId("٠٠١٣٥٤٢٤١٩")).toBe("0013542419");
    expect(normalizeNationalId("001-354 2419")).toBe("0013542419");
    expect(normalizeNationalId("12345")).toBeNull();
  });

  it("masks all but the last four digits", () => {
    expect(maskNationalId("0013542419")).toBe("******2419");
  });
});

describe("IBAN", () => {
  it("accepts a valid Iranian IBAN and names the bank", () => {
    const iban = ibanFromBban("0540105180021273113007");
    expect(iban).toBe("IR580540105180021273113007");
    expect(checkIban(iban)).toMatchObject({ ok: true, bankCode: "054", bankName: "بانک پارسیان" });
  });

  it("normalises spaces, dashes, case and Persian digits", () => {
    expect(normalizeIban(" ir58 0540-1051 8002 1273 1130 07 ")).toBe("IR580540105180021273113007");
    expect(normalizeIban("IR۵۸۰۵۴۰۱۰۵۱۸۰۰۲۱۲۷۳۱۱۳۰۰۷")).toBe("IR580540105180021273113007");
  });

  it("explains why an IBAN is refused", () => {
    expect(checkIban("IR580540105180021273113008")).toMatchObject({
      ok: false,
      problem: "checksum",
    });
    expect(checkIban("IR58054010518002127311300")).toMatchObject({ ok: false, problem: "shape" });
    expect(checkIban("GB82WEST12345698765432")).toMatchObject({ ok: false, problem: "shape" });
    expect(checkIban(ibanFromBban(`099${"0".repeat(19)}`))).toMatchObject({
      ok: false,
      problem: "bank",
    });
  });

  it("builds IBANs that pass its own check, for any account number", () => {
    for (let i = 0; i < 50; i++) {
      const bban = `054${String(1_000_000_000 + i * 7919).padStart(19, "0")}`;
      expect(checkIban(ibanFromBban(bban)).ok).toBe(true);
    }
  });

  it("masks the middle", () => {
    expect(maskIban("IR580540105180021273113007")).toBe("IR58******************3007");
  });
});

describe("Persian name matching", () => {
  const person = { firstName: "علی", lastName: "رضایی" };

  it("normalises Arabic letter variants, ZWNJ, diacritics and spaces", () => {
    expect(normalizePersianName("  علي‌  رضايي ")).toBe("علی رضایی");
    expect(normalizePersianName("كريم")).toBe("کریم");
    expect(normalizePersianName("عَلِی")).toBe("علی");
    expect(normalizePersianName("محمّد")).toBe("محمد");
  });

  it("matches the same person however the bank writes the name", () => {
    expect(ownerMatches(person, "علی رضایی")).toBe(true);
    expect(ownerMatches(person, "علي رضايي")).toBe(true);
    expect(ownerMatches(person, "رضایی علی")).toBe(true);
    expect(ownerMatches(person, "  علی   رضایی  ")).toBe(true);
    expect(ownerMatches({ firstName: "عبدالله", lastName: "احمدی" }, "عبد الله احمدی")).toBe(true);
    expect(ownerMatches({ firstName: "عبد‌الله", lastName: "احمدی" }, "عبدالله احمدی")).toBe(true);
  });

  it("does not match a different or longer or shorter name", () => {
    expect(ownerMatches(person, "مریم احمدی")).toBe(false);
    expect(ownerMatches(person, "علی رضایی زاده")).toBe(false);
    expect(ownerMatches(person, "علی")).toBe(false);
    expect(ownerMatches(person, "علی محمدی")).toBe(false);
    expect(ownerMatches(person, "")).toBe(false);
    expect(ownerMatches({ firstName: "", lastName: "" }, "")).toBe(false);
  });
});

describe("KYC environment rules", () => {
  it("defaults to the fake outside production and refuses it in production", () => {
    expect(loadEnv(baseEnv).KYC_PROVIDER).toBe("fake");
    expect(() =>
      loadEnv({
        ...baseEnv,
        NODE_ENV: "production",
        SMS_PROVIDER: "kavenegar",
        KAVENEGAR_API_KEY: "k",
        KAVENEGAR_OTP_TEMPLATE: "t",
      }),
    ).toThrow(/KYC_PROVIDER=fake/);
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
        KAVENEGAR_OTP_TEMPLATE: "t",
      }).KYC_PROVIDER,
    ).toBe("none");
  });

  it("wants a webhook secret of at least 16 characters", () => {
    expect(() => loadEnv({ ...baseEnv, KYC_WEBHOOK_SECRET: "short" })).toThrow(
      /KYC_WEBHOOK_SECRET/,
    );
    expect(
      loadEnv({ ...baseEnv, KYC_WEBHOOK_SECRET: "x".repeat(16) }).KYC_WEBHOOK_SECRET,
    ).toBeDefined();
  });
});
