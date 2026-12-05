import { createHmac, randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

/**
 * DEVELOPMENT_PLAN.md Phase 8 "done when", against the real API: a bootstrapped super admin signs in with a
 * TOTP code, creates a support user, and the support user sees a nav limited by permissions.
 * Skipped unless scripts/ubuntu-verify.sh provides the throwaway account.
 */
const LOGIN = process.env.LIVE_ADMIN_LOGIN;
const PASSWORD = process.env.LIVE_ADMIN_PASSWORD;
const API = process.env.LIVE_ADMIN_API_URL ?? "http://localhost:4001";
test.skip(
  !LOGIN || !PASSWORD,
  "needs LIVE_ADMIN_LOGIN / LIVE_ADMIN_PASSWORD (scripts/ubuntu-verify.sh, section 10c)",
);

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32(s: string): Buffer {
  let bits = "";
  for (const c of s.replace(/=+$/, "").toUpperCase())
    bits += B32.indexOf(c).toString(2).padStart(5, "0");
  const out: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
/** RFC 6238: SHA-1, 6 digits, 30 s: what any authenticator app computes from the secret. */
function totp(secret: string, at = Date.now()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = createHmac("sha1", base32(secret)).update(counter).digest();
  const o = (h[h.length - 1] ?? 0) & 0xf;
  const n = (h.readUInt32BE(o) & 0x7fffffff) % 1_000_000;
  return String(n).padStart(6, "0");
}
/** A code works once and only for a later step than the last accepted one: wait for the next step. */
const nextStep = (page: Page) => page.waitForTimeout(30_000 - (Date.now() % 30_000) + 1_000);

async function passwordStep(page: Page, login: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("نام کاربری").fill(login);
  await page.getByLabel("رمز عبور").fill(password);
  await page.getByRole("button", { name: "ادامه" }).click();
}

async function enrol(page: Page): Promise<string> {
  await expect(page).toHaveURL(/\/enroll$/);
  await page.getByRole("button", { name: "شروع راه‌اندازی" }).click();
  await expect(page.getByRole("img", { name: "کد QR برای برنامه‌ی احراز هویت" })).toBeVisible();
  await page.getByText("ورود دستی کلید").click();
  const secret = (await page.getByTestId("totp-secret").innerText()).trim();
  expect(secret).toMatch(/^[A-Z2-7]{16,}$/);
  await page.getByLabel("کد ۶ رقمی").fill(totp(secret));
  await page.getByRole("button", { name: "تأیید و فعال‌سازی" }).click();
  await expect(page.getByRole("heading", { name: "کدهای بازیابی" })).toBeVisible();
  await expect(page.locator('ul[aria-label="کدهای بازیابی"] li')).toHaveCount(10);
  await page.getByRole("checkbox", { name: /ذخیره کرده‌ام/ }).check();
  await page.getByRole("button", { name: "ادامه به پنل" }).click();
  return secret;
}

test("super admin enrols, creates a support user; the support user sees a limited nav", async ({
  page,
  browser,
}) => {
  // ---- the bootstrapped super admin: password, authenticator enrolment, dashboard
  await passwordStep(page, LOGIN!, PASSWORD!);
  const secret = await enrol(page);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "پیشخوان" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "منوی اصلی" });
  await expect(nav.getByRole("link")).toHaveText(["پیشخوان", "کارکنان و نقش‌ها", "حساب من"]);

  // the session cookie is HttpOnly: the page cannot read it, and nothing is kept in storage
  expect(await page.evaluate(() => document.cookie)).not.toMatch(/admin_sid/);
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);

  // ---- create a support user
  await page.goto("/staff");
  await page.getByRole("button", { name: "افزودن کارمند" }).click();
  const dialog = page.getByRole("dialog", { name: "افزودن کارمند" });
  const supportLogin = `live-support-${randomBytes(4).toString("hex")}@example.org`;
  await dialog.getByLabel("نام و نام خانوادگی").fill("کارشناس پشتیبانی آزمایشی");
  await dialog.getByLabel(/نام کاربری/).fill(supportLogin);
  await dialog.getByLabel("نقش", { exact: true }).selectOption("support");
  await dialog.getByRole("button", { name: "ساخت رمز تصادفی" }).click();
  const oneTime = await dialog.getByLabel("رمز عبور موقت").inputValue();
  await dialog.getByRole("button", { name: "ایجاد حساب" }).click();
  const row = page.getByRole("row", { name: new RegExp(supportLogin) });
  await expect(row).toBeVisible();
  await expect(row).toContainText("پشتیبانی");
  await expect(row).toContainText("رمز موقت");

  // ---- sign out, and sign in again with the next authenticator code
  await page.getByRole("button", { name: "خروج" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText("نشست شما پایان یافته است")).toHaveCount(0);
  await nextStep(page);
  await passwordStep(page, LOGIN!, PASSWORD!);
  await expect(page).toHaveURL(/\/login\/totp$/);
  await page.getByLabel("کد ۶ رقمی").fill("000000");
  await page.getByRole("button", { name: "ورود" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("کد واردشده صحیح نیست");
  await page.getByLabel("کد ۶ رقمی").fill(totp(secret));
  await page.getByRole("button", { name: "ورود" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole("button", { name: "خروج" }).click();
  await expect(page).toHaveURL(/\/login$/);

  // ---- the support user, in a separate browser profile
  const ctx = await browser.newContext({ locale: "fa-IR", timezoneId: "Asia/Tehran" });
  const p2 = await ctx.newPage();
  await passwordStep(p2, supportLogin, oneTime);
  await enrol(p2);
  // a one-time password must be replaced first: only the account page is offered
  await expect(p2).toHaveURL(/\/me$/);
  await expect(p2.getByText(/رمز عبور موقت شما باید/)).toBeVisible();
  await expect(p2.getByRole("navigation", { name: "منوی اصلی" }).getByRole("link")).toHaveText([
    "حساب من",
  ]);

  const fresh = `Zq9-${randomBytes(9).toString("hex")}`;
  await p2.getByLabel("رمز عبور فعلی").fill(oneTime);
  await p2.getByLabel("رمز عبور جدید", { exact: true }).fill(fresh);
  await p2.getByLabel("تکرار رمز عبور جدید").fill(fresh);
  await p2.getByRole("button", { name: "تغییر رمز عبور" }).click();
  await expect(p2.getByText("رمز عبور تغییر کرد.")).toBeVisible();

  // now the nav is limited by the role: no staff screen
  await p2.goto("/");
  const supportNav = p2.getByRole("navigation", { name: "منوی اصلی" });
  await expect(supportNav.getByRole("link")).toHaveText([
    "پیشخوان",
    "کاربران",
    "تراکنش‌ها",
    "پرونده‌ها",
    "حساب من",
  ]);
  await p2.goto("/staff");
  await expect(p2.getByText("شما به این بخش دسترسی ندارید.")).toBeVisible();
  // ...and the server refuses it even when asked directly (the nav is only a courtesy)
  const status = await p2.evaluate(async (api) => {
    const res = await fetch(`${api}/admin/staff`, { credentials: "include" });
    return res.status;
  }, API);
  expect(status).toBe(403);
  await ctx.close();
});
