import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { DISPUTE_ID, TX_REF, USER_ID } from "../src/test/fixtures";
import {
  complianceMember,
  mockAdminApi,
  newState,
  superAdmin,
  supportMember,
  type FakeState,
} from "./fake-api";

async function signIn(page: Page, state: FakeState) {
  await mockAdminApi(page, state);
  await page.goto("/login");
  await page.getByLabel("نام کاربری").fill("someone@example.org");
  await page.getByLabel("رمز عبور").fill("A-long-enough-passphrase-1");
  await page.getByRole("button", { name: "ادامه" }).click();
}

async function snapshot(page: Page, testInfo: TestInfo, name: string) {
  // Screenshots are attached to the report so RTL can be eyeballed in each browser (no baselines to maintain).
  await testInfo.attach(`${name}-${testInfo.project.name}`, {
    body: await page.screenshot({ fullPage: true }),
    contentType: "image/png",
  });
}

test.describe("sign-in", () => {
  test("password, then the authenticator code, then the dashboard", async ({ page }, testInfo) => {
    const state = newState(superAdmin);
    await signIn(page, state);
    await expect(page).toHaveURL(/\/login\/totp$/);
    await snapshot(page, testInfo, "totp");

    await page.getByLabel("کد ۶ رقمی").fill("000000");
    await page.getByRole("button", { name: "ورود" }).click();
    // (Next.js' own route announcer is also role=alert, so look inside <main>.)
    await expect(page.getByRole("main").getByRole("alert")).toContainText("کد واردشده صحیح نیست");

    await page.getByLabel("کد ۶ رقمی").fill("123456");
    await page.getByRole("button", { name: "ورود" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1, name: "پیشخوان" })).toBeVisible();
    await expect(page.getByText("مدیر آزمایشی", { exact: true })).toBeVisible();
    await snapshot(page, testInfo, "dashboard");
  });

  test("first sign-in: QR, confirmation, recovery codes, then the account page", async ({
    page,
  }, testInfo) => {
    const state = newState({ ...superAdmin, mustChangePassword: true }, { next: "enroll" });
    await signIn(page, state);
    await expect(page).toHaveURL(/\/enroll$/);

    await page.getByRole("button", { name: "شروع راه‌اندازی" }).click();
    await expect(page.getByRole("img", { name: "کد QR برای برنامه‌ی احراز هویت" })).toBeVisible();
    await snapshot(page, testInfo, "enroll");

    await page.getByLabel("کد ۶ رقمی").fill("654321");
    await page.getByRole("button", { name: "تأیید و فعال‌سازی" }).click();
    await expect(page.getByRole("heading", { name: "کدهای بازیابی" })).toBeVisible();
    await expect(page.getByText("abcd0-fghj0")).toBeVisible();
    // nothing about the secret or the codes is kept in the browser
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);

    await page.getByRole("checkbox", { name: /ذخیره کرده‌ام/ }).check();
    await page.getByRole("button", { name: "ادامه به پنل" }).click();
    await expect(page).toHaveURL(/\/me$/);
    await expect(page.getByText(/رمز عبور موقت شما باید/)).toBeVisible();
  });

  test("without a session the panel sends you to the login", async ({ page }) => {
    await mockAdminApi(page, newState(superAdmin));
    await page.goto("/staff");
    await expect(page).toHaveURL(/\/login\?ended=1$/);
    await expect(page.getByText("نشست شما پایان یافته است")).toBeVisible();
  });
});

test.describe("navigation by permission", () => {
  test("a super admin sees the staff screen", async ({ page }) => {
    const state = newState(superAdmin, { signedInAs: superAdmin });
    await mockAdminApi(page, state);
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "منوی اصلی" });
    await expect(nav.getByRole("link")).toHaveText(["پیشخوان", "کارکنان و نقش‌ها", "حساب من"]);
  });

  test("a support member does not", async ({ page }) => {
    const state = newState(supportMember, { signedInAs: supportMember });
    await mockAdminApi(page, state);
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "منوی اصلی" });
    await expect(nav.getByRole("link")).toHaveText([
      "پیشخوان",
      "کاربران",
      "تراکنش‌ها",
      "پرونده‌ها",
      "حساب من",
    ]);
    // typing the address anyway shows no staff data and makes no staff call
    await page.goto("/staff");
    await expect(page.getByText("شما به این بخش دسترسی ندارید.")).toBeVisible();
    expect(state.calls.filter((c) => c.path === "/admin/staff")).toEqual([]);
  });

  test("a super admin creates a support user", async ({ page }, testInfo) => {
    const state = newState(superAdmin, { signedInAs: superAdmin });
    await mockAdminApi(page, state);
    await page.goto("/staff");
    await page.getByRole("button", { name: "افزودن کارمند" }).click();
    const dialog = page.getByRole("dialog", { name: "افزودن کارمند" });
    await dialog.getByLabel("نام و نام خانوادگی").fill("علی پشتیبان");
    await dialog.getByLabel(/نام کاربری/).fill("support1@example.org");
    await dialog.getByLabel("نقش", { exact: true }).selectOption("support");
    await dialog.getByRole("button", { name: "ساخت رمز تصادفی" }).click();
    await snapshot(page, testInfo, "create-staff");
    await dialog.getByRole("button", { name: "ایجاد حساب" }).click();

    const row = page.getByRole("row", { name: /علی پشتیبان/ });
    await expect(row).toBeVisible();
    await expect(row).toContainText("support1@example.org");
    await expect(row).toContainText("پشتیبانی");
    await expect(row).toContainText("رمز موقت");
    await snapshot(page, testInfo, "staff-list");
  });
});

test.describe("support and users", () => {
  const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
  const axe = async (page: Page, where: string) => {
    const results = await new AxeBuilder({ page }).withTags(tags).analyze();
    expect(
      results.violations.map((v) => `${where} ${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`),
    ).toEqual([]);
  };

  test("support finds a customer from the top bar and sees only masked data", async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000); // six accessibility scans
    const state = newState(supportMember, { signedInAs: supportMember });
    await mockAdminApi(page, state);
    await page.goto("/");
    const bar = page.getByRole("search", { name: "جستجوی کاربر یا تراکنش" });
    await bar.getByRole("textbox").fill("09121234567");
    await bar.getByRole("button", { name: "جستجو" }).click();
    await expect(page).toHaveURL(/\/users$/);
    await expect(page.getByRole("cell", { name: "۰۹۱۲•••۴۵۶۷", exact: true })).toBeVisible();
    await axe(page, "/users");
    await snapshot(page, testInfo, "users");

    await page.getByRole("link", { name: /مشاهده‌ی کاربر/ }).click();
    await expect(page).toHaveURL(new RegExp(`/users/${USER_ID}$`));
    await expect(page.getByRole("tab")).toHaveCount(9);
    await expect(page.getByRole("button", { name: /^نمایش/ })).toHaveCount(0);
    await axe(page, "profile");
    await snapshot(page, testInfo, "user-profile");
    for (const tab of ["احراز هویت", "کیف و جیب‌ها", "تراکنش‌ها", "نشست‌ها و دستگاه‌ها"]) {
      await page.getByRole("tab", { name: tab }).click();
      await expect(page.getByText("در حال بارگذاری")).toHaveCount(0);
      await axe(page, tab);
    }
    await expect(page).toHaveURL(/tab=sessions/);
    // the term never reached the address bar or the browser's storage
    expect(page.url()).not.toContain("0912");
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
  });

  test("compliance reveals a number only after giving a reason", async ({ page }, testInfo) => {
    const state = newState(complianceMember, { signedInAs: complianceMember });
    await mockAdminApi(page, state);
    await page.goto(`/users/${USER_ID}`);
    await page.getByRole("button", { name: "نمایش شماره‌ی موبایل" }).click();
    const dialog = page.getByRole("dialog", { name: "نمایش شماره‌ی موبایل" });
    const confirm = dialog.getByRole("button", { name: "نمایش" });
    await expect(confirm).toBeDisabled();
    await dialog.getByRole("textbox", { name: "دلیل نمایش" }).fill("تماس مشتری");
    await axe(page, "reveal dialog");
    await snapshot(page, testInfo, "reveal");
    await confirm.click();
    await expect(page.getByText("۰۹۱۲۱۲۳۴۵۶۷")).toBeVisible();
    expect(state.calls.find((c) => c.method === "POST")?.body).toEqual({
      field: "phone",
      reason: "تماس مشتری",
    });
  });

  test("a transaction, the case queue and one case", async ({ page }, testInfo) => {
    await mockAdminApi(page, newState(supportMember, { signedInAs: supportMember }));
    for (const [path, name] of [
      [`/transactions/${TX_REF}`, "transaction"],
      ["/disputes", "disputes"],
      [`/disputes/${DISPUTE_ID}`, "dispute"],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByText("در حال بارگذاری")).toHaveCount(0);
      await expect(page.getByText("برداشت ناموفق").first()).toBeVisible();
      await axe(page, path);
      await snapshot(page, testInfo, name);
    }
  });
});

test.describe("right-to-left layout", () => {
  test("the document is RTL and the sidebar sits on the right", async ({ page }) => {
    await mockAdminApi(page, newState(superAdmin, { signedInAs: superAdmin }));
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "fa");
    const nav = await page.getByRole("navigation", { name: "منوی اصلی" }).boundingBox();
    const main = await page.getByRole("main").boundingBox();
    expect(nav && main && nav.x > main.x).toBe(true);
    // the page title starts at the right edge of the content column
    const h1 = await page.getByRole("heading", { level: 1 }).boundingBox();
    expect(h1 && main && h1.x + h1.width > main.x + main.width - 80).toBe(true);
  });
});

test.describe("accessibility (axe, WCAG 2.2 AA, including colour contrast)", () => {
  const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

  test("the login page", async ({ page }) => {
    await mockAdminApi(page, newState(superAdmin));
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "ورود به پنل مدیریت" })).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(tags).analyze();
    expect(
      results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`),
    ).toEqual([]);
  });

  test("the signed-in shell and the staff page", async ({ page }) => {
    const state = newState(superAdmin, {
      signedInAs: superAdmin,
      staff: [
        {
          id: superAdmin.id,
          login: superAdmin.login,
          fullName: superAdmin.fullName,
          roleId: "super_admin",
          status: "active",
          mustChangePassword: false,
          totpEnrolled: true,
          createdAt: "2026-11-01T08:00:00.000Z",
        },
      ],
    });
    await mockAdminApi(page, state);
    for (const path of ["/", "/staff", "/me"]) {
      await page.goto(path);
      await expect(page.getByRole("main")).toBeVisible();
      await expect(page.getByText("در حال بارگذاری")).toHaveCount(0);
      const results = await new AxeBuilder({ page }).withTags(tags).analyze();
      expect(
        results.violations.map((v) => `${path} ${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`),
      ).toEqual([]);
    }
  });
});
