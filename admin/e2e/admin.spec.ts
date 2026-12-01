import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { mockAdminApi, newState, superAdmin, supportMember, type FakeState } from "./fake-api";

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
    await expect(nav.getByRole("link")).toHaveText(["پیشخوان", "حساب من"]);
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
