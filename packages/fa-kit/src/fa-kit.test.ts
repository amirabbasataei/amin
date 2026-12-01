import { describe, expect, it } from "vitest";
import {
  PLACEHOLDER,
  faDigits,
  formatAmount,
  formatJalali,
  isolateLtr,
  maskIban,
  maskLogin,
  maskNationalId,
  maskPhone,
  stripBidi,
  toJalali,
  toLatinDigits,
} from "./index";

describe("faDigits", () => {
  it("turns Latin digits into Persian digits", () => {
    expect(faDigits("0912 3456")).toBe("۰۹۱۲ ۳۴۵۶");
    expect(faDigits(42)).toBe("۴۲");
  });
});

describe("toLatinDigits", () => {
  it("converts Persian and Arabic-Indic digits and leaves the rest", () => {
    expect(toLatinDigits("۱۲۳٤٥٦ab-7")).toBe("123456ab-7");
  });
});

describe("formatAmount", () => {
  it("groups whole rial amounts", () => {
    expect(formatAmount("0")).toBe("۰");
    expect(formatAmount("999")).toBe("۹۹۹");
    expect(formatAmount("1000")).toBe("۱٬۰۰۰");
    expect(formatAmount("123456789")).toBe("۱۲۳٬۴۵۶٬۷۸۹");
  });

  it("places the decimal point from the asset's decimals", () => {
    expect(formatAmount("150", 2)).toBe("۱٫۵");
    expect(formatAmount("5", 2)).toBe("۰٫۰۵");
    expect(formatAmount("200", 2)).toBe("۲");
    expect(formatAmount("200", 2, { trimZeros: false })).toBe("۲٫۰۰");
    expect(formatAmount("100000001", 8)).toBe("۱٫۰۰۰۰۰۰۰۱");
  });

  it("is exact beyond Number.MAX_SAFE_INTEGER", () => {
    expect(formatAmount("9007199254740993")).toBe("۹٬۰۰۷٬۱۹۹٬۲۵۴٬۷۴۰٬۹۹۳");
    expect(formatAmount("123456789012345678901234567890", 6)).toBe(
      "۱۲۳٬۴۵۶٬۷۸۹٬۰۱۲٬۳۴۵٬۶۷۸٬۹۰۱٬۲۳۴٫۵۶۷۸۹",
    );
  });

  it("handles signs", () => {
    expect(formatAmount("-1500")).toBe("−۱٬۵۰۰");
    expect(formatAmount("1500", 0, { showPlus: true })).toBe("+۱٬۵۰۰");
    expect(formatAmount("-0")).toBe("۰");
    expect(formatAmount("0", 0, { showPlus: true })).toBe("۰");
  });

  it("never shows a wrong number for a bad payload", () => {
    for (const bad of ["", "1.5", "1e3", "abc", " 1", "--1", "۱۲"]) {
      expect(formatAmount(bad)).toBe(PLACEHOLDER);
    }
    expect(formatAmount("10", -1)).toBe(PLACEHOLDER);
    expect(formatAmount("10", 1.5)).toBe(PLACEHOLDER);
  });
});

describe("masks", () => {
  it("masks a mobile number in both notations", () => {
    expect(maskPhone("+989121234567")).toBe("۰۹۱۲•••۴۵۶۷");
    expect(maskPhone("09121234567")).toBe("۰۹۱۲•••۴۵۶۷");
    expect(maskPhone("۰۹۱۲۱۲۳۴۵۶۷")).toBe("۰۹۱۲•••۴۵۶۷");
    expect(maskPhone("0912 123 4567")).toBe("۰۹۱۲•••۴۵۶۷");
  });

  it("fully masks anything that is not a mobile number", () => {
    expect(maskPhone("02112345678")).toBe("••••••••");
    expect(maskPhone("")).toBe("••••••••");
  });

  it("masks an IBAN down to the last five digits", () => {
    expect(maskIban("IR120170000000123456789012")).toBe("IR•• •••• … ۸۹۰۱۲");
    expect(maskIban("ir12 0170 0000 0012 3456 7890 12")).toBe("IR•• •••• … ۸۹۰۱۲");
    expect(maskIban("not an iban")).toBe("IR•• •••• …");
  });

  it("masks a national id", () => {
    expect(maskNationalId("0012345678")).toBe("۰۰۱••••۶۷۸");
    expect(maskNationalId("123")).toBe("••••••••••");
  });

  it("masks a staff login", () => {
    expect(maskLogin("ali.rezaei@example.org")).toBe("a•••@example.org");
    expect(maskLogin("support1")).toBe("su•••");
  });

  it("never returns the middle digits", () => {
    expect(maskPhone("09121234567")).not.toMatch(/[۱۲۳].*[۱۲۳].*[۱۲۳]/u);
    expect(maskNationalId("0012345678")).not.toContain("۳۴۵");
  });
});

describe("Jalali dates (Tehran time)", () => {
  // The equinox of 2026 is 20 March 14:46 UTC, which is after Tehran noon, so Nowruz is 21 March.
  it("converts to calendar fields", () => {
    expect(toJalali("2026-03-21T08:00:00Z")).toEqual({
      year: 1405,
      month: 1,
      day: 1,
      hour: 11,
      minute: 30,
    });
  });

  it("evaluates the day in Tehran, not UTC", () => {
    // 21:00 UTC is 00:30 the next day in Tehran (UTC+3:30, no DST since 2022).
    expect(toJalali("2026-03-20T21:00:00Z")).toMatchObject({
      month: 1,
      day: 1,
      hour: 0,
      minute: 30,
    });
    expect(toJalali("2026-03-20T20:00:00Z")).toMatchObject({ month: 12, day: 29, hour: 23 });
  });

  it("formats in Persian digits and month names", () => {
    expect(formatJalali("2026-03-21T08:00:00Z", "date")).toBe("۱ فروردین ۱۴۰۵");
    expect(formatJalali("2026-03-21T08:00:00Z", "time")).toBe("۱۱:۳۰");
    expect(formatJalali("2026-03-21T08:00:00Z", "numeric")).toBe("۱۴۰۵/۰۱/۰۱");
    expect(formatJalali("2026-03-21T08:00:00Z", "datetime")).toBe("۱ فروردین ۱۴۰۵، ۱۱:۳۰");
  });

  it("renders a missing or invalid date as a dash", () => {
    expect(formatJalali(null)).toBe(PLACEHOLDER);
    expect(formatJalali(undefined)).toBe(PLACEHOLDER);
    expect(formatJalali("not a date")).toBe(PLACEHOLDER);
    expect(toJalali("not a date")).toBeNull();
  });
});

describe("bidi helpers", () => {
  it("isolates and strips", () => {
    expect(isolateLtr("a@b.c")).toBe("⁦a@b.c⁩");
    expect(stripBidi(isolateLtr("x‮y"))).toBe("xy");
  });
});
