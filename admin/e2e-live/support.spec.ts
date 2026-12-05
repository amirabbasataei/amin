import { createHmac } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

/**
 * DEVELOPMENT_PLAN.md Phase 13 "done when", against the real API: a support member finds a customer by phone
 * and sees masked data with no way to reveal it; compliance reveals it only after giving a reason.
 * Skipped unless scripts/ubuntu-verify.sh (section 10h) provides two enrolled members and a customer.
 */
const SUPPORT = member("LIVE_SUPPORT");
const COMPLIANCE = member("LIVE_COMPLIANCE");
const PHONE = process.env.LIVE_CUSTOMER_PHONE;
const TX_REF = process.env.LIVE_TX_REF;
test.skip(
  !SUPPORT || !COMPLIANCE || !PHONE || !TX_REF,
  "needs LIVE_SUPPORT_*, LIVE_COMPLIANCE_*, LIVE_CUSTOMER_PHONE and LIVE_TX_REF (scripts/ubuntu-verify.sh, 10h)",
);

function member(prefix: string) {
  const login = process.env[`${prefix}_LOGIN`];
  const password = process.env[`${prefix}_PASSWORD`];
  const secret = process.env[`${prefix}_SECRET`];
  return login && password && secret ? { login, password, secret } : null;
}

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32(s: string): Buffer {
  let bits = "";
  for (const c of s.replace(/=+$/, "").toUpperCase())
    bits += B32.indexOf(c).toString(2).padStart(5, "0");
  const out: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
/** RFC 6238: SHA-1, 6 digits, 30 s. */
function totp(secret: string, at = Date.now()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = createHmac("sha1", base32(secret)).update(counter).digest();
  const o = (h[h.length - 1] ?? 0) & 0xf;
  const n = (h.readUInt32BE(o) & 0x7fffffff) % 1_000_000;
  return String(n).padStart(6, "0");
}
const faDigits = (s: string) => s.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹".charAt(Number(d)));

async function signIn(page: Page, who: NonNullable<ReturnType<typeof member>>) {
  // The member enrolled moments ago: a code works once, so wait for the next 30 s step.
  await page.waitForTimeout(30_000 - (Date.now() % 30_000) + 1_000);
  await page.goto("/login");
  await page.getByLabel("نام کاربری").fill(who.login);
  await page.getByLabel("رمز عبور").fill(who.password);
  await page.getByRole("button", { name: "ادامه" }).click();
  await expect(page).toHaveURL(/\/login\/totp$/);
  await page.getByLabel("کد ۶ رقمی").fill(totp(who.secret));
  await page.getByRole("button", { name: "ورود" }).click();
  await expect(page).toHaveURL(/\/$/);
}

async function findCustomer(page: Page, phone: string) {
  const bar = page.getByRole("search", { name: "جستجوی کاربر یا تراکنش" });
  await bar.getByRole("textbox").fill(phone);
  await bar.getByRole("button", { name: "جستجو" }).click();
  await expect(page).toHaveURL(/\/users$/);
  const open = page.getByRole("link", { name: /مشاهده‌ی کاربر/ });
  await expect(open).toHaveCount(1);
  await open.click();
  await expect(page).toHaveURL(/\/users\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("tab")).toHaveCount(9);
}

test("support sees a customer masked; compliance reveals with a reason", async ({
  page,
  browser,
}) => {
  const phone = PHONE as string;
  const local = faDigits(phone);
  const masked = `${local.slice(0, 4)}•••${local.slice(-4)}`;

  // ---- support: find by phone, masked, no reveal
  await signIn(page, SUPPORT as NonNullable<typeof SUPPORT>);
  await findCustomer(page, phone);
  const main = page.getByRole("main");
  await expect(main.getByText(masked).first()).toBeVisible();
  await expect(main).not.toContainText(local);
  await expect(page.getByRole("button", { name: /^نمایش/ })).toHaveCount(0);
  expect(page.url()).not.toContain(phone);

  await page.getByRole("tab", { name: "تراکنش‌ها" }).click();
  await page.getByRole("link", { name: TX_REF as string }).click();
  await expect(page.getByRole("heading", { level: 1, name: "تراکنش" })).toBeVisible();
  await expect(page.getByText("حساب سامانه")).toBeVisible();
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);

  // ---- compliance, in a separate browser profile: a reason, then the value, then gone again
  const ctx = await browser.newContext({ locale: "fa-IR", timezoneId: "Asia/Tehran" });
  const p2 = await ctx.newPage();
  await signIn(p2, COMPLIANCE as NonNullable<typeof COMPLIANCE>);
  await findCustomer(p2, phone);
  await p2.getByRole("button", { name: "نمایش شماره‌ی موبایل" }).click();
  const dialog = p2.getByRole("dialog", { name: "نمایش شماره‌ی موبایل" });
  const confirm = dialog.getByRole("button", { name: "نمایش" });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("textbox", { name: "دلیل نمایش" }).fill("آزمون زنده‌ی پنل");
  await confirm.click();
  await expect(p2.getByText(local)).toBeVisible();
  await p2.getByRole("button", { name: "پنهان‌سازی شماره‌ی موبایل" }).click();
  await expect(p2.getByText(local)).toHaveCount(0);

  await p2.getByRole("tab", { name: "لاگ" }).click();
  await expect(p2.getByRole("cell", { name: /آزمون زنده‌ی پنل/ }).first()).toBeVisible();
  await ctx.close();
});
