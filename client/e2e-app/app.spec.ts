import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { codeCount, nextCode, SMS_LOG } from "../e2e-live/sms-log";

/**
 * Phase 12 "done when", in a real browser against a real API with the fake SMS and identity providers: sign
 * in with a code that exists only in the API's log, see a real empty wallet, keep nothing in the browser but
 * HttpOnly cookies, and drive the reads and the few writes of this phase through the screens, including a
 * step-up and the passkey buttons (virtual authenticator).
 *
 * Fake rules (backend/src/kyc/fakes.ts): a national ID not starting with 9 matches the mobile and is named
 * «علی رضایی»; an IBAN ending in 1 belongs to that name.
 */
const random = (digits: number) =>
  String(Math.floor(Math.random() * 10 ** digits)).padStart(digits, "0");
const phone = `0912${random(7)}`;
const e164 = `+98${phone.slice(1)}`;

function nationalId(): string {
  const body = `1${random(8)}`;
  const sum = [...body].reduce((s, d, i) => s + Number(d) * (10 - i), 0) % 11;
  return `${body}${sum < 2 ? sum : 11 - sum}`;
}

function ownIban(): string {
  const bban = `05401051800${random(8)}001`;
  let r = 0;
  for (const ch of `${bban}182700`) r = (r * 10 + Number(ch)) % 97;
  return `IR${String(98 - r).padStart(2, "0")}${bban}`;
}

let context: BrowserContext;
let page: Page;
let codeAskedAt = 0;
const violations: string[] = [];

/** The server lets one code per minute go to a number; sign-in and step-up share it. */
async function waitForResendCooldown() {
  const left = codeAskedAt + 61_000 - Date.now();
  if (left > 0) await page.waitForTimeout(left);
}

/** Inside the step-up dialog: ask for the SMS code, read it from the log, send it. */
async function passStepUp() {
  const dialog = page.getByRole("dialog", { name: "تأیید هویت" });
  await expect(dialog).toBeVisible();
  await waitForResendCooldown();
  const before = codeCount(e164);
  await dialog.getByRole("button", { name: "دریافت کد پیامکی" }).click();
  codeAskedAt = Date.now();
  await dialog.getByLabel("کد ارسال‌شده به شماره‌ی شما").fill(await nextCode(e164, before));
  await dialog.getByRole("button", { name: "تأیید", exact: true }).click();
  await expect(dialog).toBeHidden();
}

/** What the browser keeps: web storage empty, and every cookie out of scripts' reach. */
async function expectNothingKept() {
  const kept = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    databases: (await indexedDB.databases()).length,
    scriptCookies: document.cookie,
  }));
  expect(kept).toEqual({ local: 0, session: 0, databases: 0, scriptCookies: "" });
  const cookies = await context.cookies();
  expect(cookies.filter((c) => !c.httpOnly).map((c) => c.name)).toEqual([]);
}

test.describe.serial("the customer app against the live API", () => {
  test.skip(!SMS_LOG, "LIVE_SMS_LOG is not set (see playwright.app.config.ts)");

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext({ locale: "fa-IR", timezoneId: "Asia/Tehran" });
    page = await context.newPage();
    page.on("console", (m) => {
      if (/Content Security Policy/i.test(m.text())) violations.push(m.text());
    });
    page.on("pageerror", (e) => violations.push(`page error: ${e.message}`));
    const cdp = await context.newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        ctap2Version: "ctap2_1",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
  });

  test.afterAll(async () => {
    await context.close();
  });

  test("a visitor is sent to sign in, and signs in with the code from the API's log", async () => {
    await page.goto("/home");
    await expect(page).toHaveURL(/\/login$/);
    await page.getByLabel("شماره‌ی موبایل").fill(phone);
    await page.getByRole("button", { name: "ادامه" }).click();
    codeAskedAt = Date.now();
    const code = await nextCode(e164);
    // The code is nowhere in the page: only the API's log has it.
    expect(await page.content()).not.toContain(code);
    await page.getByLabel(/کد ارسال‌شده به/).fill(code);
    await page.getByRole("button", { name: "ورود", exact: true }).click();
    await expect(page).toHaveURL(/\/home$/);
  });

  test("the wallet is real and empty, and the browser keeps only HttpOnly cookies", async () => {
    await expect(page.getByTestId("wallet-total")).toHaveText("۰");
    await expect(page.getByText("هنوز تراکنشی ندارید.")).toBeVisible();
    await expect(page.getByRole("link", { name: "جمع‌سپاری امیان" }).first()).toBeVisible();
    await expectNothingKept();
    expect((await context.cookies()).map((c) => c.name)).toContain("kif_sid");

    await page.reload();
    await expect(page.getByTestId("wallet-total")).toHaveText("۰");

    await page.goto("/activity");
    await expect(page.getByText("هنوز تراکنشی ندارید.")).toBeVisible();
    await page.goto("/notifications");
    await expect(page.getByText("اعلانی ندارید.")).toBeVisible();
    await page.goto("/assets/rial");
    await expect(page.getByText("هنوز گردشی ندارد.")).toBeVisible();
    await page.goto("/withdraw");
    await expect(page.getByText(/این صفحه هنوز به حساب شما وصل نیست/)).toBeVisible();
  });

  test("a goal pocket is created on the server", async () => {
    await page.goto("/pockets");
    await page.getByRole("button", { name: "جیب جدید" }).click();
    await page.getByLabel("نام جیب").fill("سفر آزمایشی");
    await page.getByLabel("مبلغ", { exact: false }).first().fill("5000000");
    await page.getByRole("button", { name: "ساختن جیب" }).click();
    await expect(page.getByRole("link", { name: "سفر آزمایشی" })).toBeVisible();
    await page.reload();
    await page.getByRole("link", { name: "سفر آزمایشی" }).click();
    // Level 0: the server says the lock is not available yet, and why.
    await expect(page.getByText(/اول احراز هویت را کامل کنید/)).toBeVisible();
  });

  test("identity and a bank account are verified by the server", async () => {
    await page.goto("/verify");
    await page.getByLabel("کد ملی").fill(nationalId());
    await page.getByLabel("روز تولد").fill("17");
    await page.getByLabel("ماه تولد").selectOption("5");
    await page.getByLabel("سال تولد").fill("1370");
    await page.getByRole("button", { name: "تأیید هویت" }).click();
    await expect(page.getByText(/هویت تأییدشده: علی رضایی/)).toBeVisible();
    await expect(page.getByText("۵۰٬۰۰۰٬۰۰۰ ریال")).toBeVisible();

    await page.goto("/settings");
    await page.getByLabel("شماره‌ی شبا").fill(ownIban());
    await page.getByRole("button", { name: "افزودن حساب" }).click();
    await expect(page.getByText("بانک پارسیان")).toBeVisible();
  });

  /** Fills the top-up form, confirms, and lands on the fake gateway's page. */
  async function goToGateway(amount: string) {
    await page.goto("/topup");
    await expect(page.getByLabel("واریز به")).toBeVisible();
    await page.getByRole("textbox", { name: "مبلغ" }).fill(amount);
    await page.getByRole("button", { name: "ادامه" }).click();
    await page.getByRole("button", { name: "رفتن به درگاه" }).click();
    await expect(page).toHaveURL(/\/fake-psp\/pay\//);
  }

  test("a top-up goes through the gateway page and the server credits it", async () => {
    await goToGateway("5000000");
    await page.getByRole("link", { name: "پرداخت موفق" }).click();
    await expect(page).toHaveURL(/\/topup\/return\?id=/);
    await expect(page.getByRole("heading", { name: "حساب شما شارژ شد" })).toBeVisible();
    await expect(page.getByText(/^KF-/)).toBeVisible();
    await page.getByRole("link", { name: "تمام" }).click();
    await expect(page.getByTestId("wallet-total")).toHaveText("۵٬۰۰۰٬۰۰۰");

    await goToGateway("20000");
    await page.getByRole("link", { name: "انصراف" }).click();
    await expect(page.getByRole("heading", { name: "پرداخت لغو شد" })).toBeVisible();
    await page.goto("/home");
    await expect(page.getByTestId("wallet-total")).toHaveText("۵٬۰۰۰٬۰۰۰");
    await expectNothingKept();
  });

  test("locking a pocket asks for a step-up and then goes through", async () => {
    await page.goto("/pockets");
    await page.getByRole("link", { name: "سفر آزمایشی" }).click();
    await page.getByRole("button", { name: "قفل کردن" }).click();
    await page.getByRole("button", { name: "۳ ماه" }).click();
    await expect(page.getByText(/برگشت‌پذیر نیست/)).toBeVisible();
    await page.getByRole("button", { name: "تأیید و قفل" }).click();
    await passStepUp();
    await expect(page.getByText(/برداشت تا .* بسته است/)).toBeVisible();
    await expect(page.getByRole("button", { name: "تمدید قفل" })).toBeVisible();
  });

  test("a passkey is added in settings and then signs in from the login page", async () => {
    await page.goto("/settings");
    await expect(page.getByText("هنوز دستگاهی اضافه نشده است.")).toBeVisible();
    await page.getByRole("button", { name: "افزودن این دستگاه" }).click();
    await passStepUp();
    await expect(page.getByText(/اضافه‌شده در/)).toBeVisible();

    await page.getByRole("button", { name: "خروج از حساب" }).click();
    await expect(page).toHaveURL("http://localhost:3100/");
    expect((await context.cookies()).map((c) => c.name)).not.toContain("kif_sid");
    await page.goto("/home");
    await expect(page).toHaveURL(/\/login$/);

    await page.getByRole("button", { name: "ورود با اثرانگشت یا چهره" }).click();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByTestId("wallet-total")).toHaveText("۵٬۰۰۰٬۰۰۰");
    await expectNothingKept();
  });

  test("nothing broke the content security policy and no page threw", () => {
    expect(violations).toEqual([]);
  });
});
