import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "@/test/axe";
import { installFakeApi, json, ME, noContent, problem } from "@/test/fake-api";
import { navigationMock, resetNavigation } from "@/test/navigation";
import { renderApp } from "@/test/render";
import { generatePassword } from "./password";
import { StaffPage } from "./StaffPage";

vi.mock("next/navigation", () => navigationMock);

beforeEach(() => resetNavigation("/staff"));
afterEach(() => vi.unstubAllGlobals());

const member = (over: Record<string, unknown> = {}) => ({
  id: "33333333-3333-4333-8333-333333333333",
  login: "support1@example.org",
  fullName: "علی پشتیبان",
  roleId: "support",
  status: "active",
  mustChangePassword: false,
  totpEnrolled: true,
  createdAt: "2026-11-01T08:00:00.000Z",
  ...over,
});
const SELF = member({ id: ME.id, login: ME.login, fullName: ME.fullName, roleId: "super_admin" });
const ROLES = {
  roles: [
    { id: "support", nameFa: "پشتیبانی", nameEn: "Support", permissions: ["users.read"] },
    { id: "auditor", nameFa: "حسابرس", nameEn: "Auditor", permissions: ["audit.read"] },
    {
      id: "super_admin",
      nameFa: "مدیر سیستم",
      nameEn: "Super admin",
      permissions: ["staff.manage"],
    },
  ],
};

const base = (staff = [SELF, member()]) => ({
  "GET /admin/me": json(ME),
  "GET /admin/staff": json({ staff }),
  "GET /admin/roles": json(ROLES),
});

describe("StaffPage", () => {
  it("lists staff with role, status and a Jalali date, and has no axe violations", async () => {
    installFakeApi(base());
    const { container } = renderApp(<StaffPage />);
    const row = (await screen.findByText("علی پشتیبان")).closest("tr")!;
    expect(within(row).getByText("support1@example.org")).toBeInTheDocument();
    expect(within(row).getByText("پشتیبانی")).toBeInTheDocument();
    expect(within(row).getAllByText("فعال")).toHaveLength(2); // status and second factor
    expect(within(row).getByText("۱۰ آبان ۱۴۰۵")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("offers no actions on your own row", async () => {
    installFakeApi(base());
    renderApp(<StaffPage />);
    await screen.findByText("علی پشتیبان");
    const own = screen.getByText(ME.fullName).closest("tr")!;
    expect(within(own).queryByRole("button")).toBeNull();
    const other = screen.getByText("علی پشتیبان").closest("tr")!;
    expect(within(other).getByRole("button", { name: "تغییر نقش" })).toBeInTheDocument();
  });

  it("flags a one-time password and a missing authenticator", async () => {
    installFakeApi(base([SELF, member({ mustChangePassword: true, totpEnrolled: false })]));
    renderApp(<StaffPage />);
    const row = (await screen.findByText("علی پشتیبان")).closest("tr")!;
    expect(within(row).getByText("رمز موقت")).toBeInTheDocument();
    expect(within(row).getByText("راه‌اندازی نشده")).toBeInTheDocument();
  });

  it("shows no data and makes no staff calls for a role without staff.manage", async () => {
    const fake = installFakeApi({
      "GET /admin/me": json({ ...ME, roleId: "support", permissions: ["users.read"] }),
    });
    renderApp(<StaffPage />);
    expect(await screen.findByText("شما به این بخش دسترسی ندارید.")).toBeInTheDocument();
    expect(
      fake.calledPaths().filter((p) => p.includes("/admin/staff") || p.includes("/admin/roles")),
    ).toEqual([]);
  });

  it("shows a retryable error when the list cannot load", async () => {
    installFakeApi({ ...base(), "GET /admin/staff": problem(500, "INTERNAL") });
    renderApp(<StaffPage />);
    expect(
      await screen.findByText(
        "خطای غیرمنتظره‌ای رخ داد. در صورت تکرار، شناسه‌ی درخواست را به تیم فنی اطلاع دهید.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("req-test")).toBeInTheDocument();
  });

  it("creates a support member (no idempotency key: the body carries a password)", async () => {
    const user = userEvent.setup();
    let created = false;
    const fake = installFakeApi({
      ...base(),
      "GET /admin/staff": () => json({ staff: created ? [SELF, member()] : [SELF] }),
      "POST /admin/staff": () => {
        created = true;
        return json(member(), 201);
      },
    });
    renderApp(<StaffPage />);
    await user.click(await screen.findByRole("button", { name: "افزودن کارمند" }));
    const dialog = await screen.findByRole("dialog", { name: "افزودن کارمند" });

    await user.type(within(dialog).getByLabelText("نام و نام خانوادگی"), "علی پشتیبان");
    await user.type(within(dialog).getByLabelText(/نام کاربری/), "support1@example.org");
    await user.selectOptions(within(dialog).getByLabelText("نقش"), "support");
    await user.click(within(dialog).getByRole("button", { name: "ساخت رمز تصادفی" }));
    const password = (within(dialog).getByLabelText("رمز عبور موقت") as HTMLInputElement).value;
    expect(password).toHaveLength(16);
    await user.click(within(dialog).getByRole("button", { name: "ایجاد حساب" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByText("علی پشتیبان")).toBeInTheDocument();
    const post = fake.calls.find((c) => c.method === "POST" && c.path === "/admin/staff");
    expect(post?.body).toEqual({
      fullName: "علی پشتیبان",
      login: "support1@example.org",
      roleId: "support",
      initialPassword: password,
    });
    expect(post?.headers.get("idempotency-key")).toBeNull();
    expect(post?.headers.get("x-csrf-token")).toBeTruthy();
    expect(screen.getByRole("status")).toHaveTextContent("حساب کارمند ایجاد شد.");
  });

  it("shows the server's reason when a login already exists, and keeps the dialog", async () => {
    const user = userEvent.setup();
    installFakeApi({ ...base(), "POST /admin/staff": problem(409, "CONFLICT") });
    renderApp(<StaffPage />);
    await user.click(await screen.findByRole("button", { name: "افزودن کارمند" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("نام و نام خانوادگی"), "نام");
    await user.type(within(dialog).getByLabelText(/نام کاربری/), "dup@example.org");
    await user.selectOptions(within(dialog).getByLabelText("نقش"), "support");
    await user.type(within(dialog).getByLabelText("رمز عبور موقت"), "x");
    await user.click(within(dialog).getByRole("button", { name: "ایجاد حساب" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("سازگار نیست");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("explains a rejected password", async () => {
    const user = userEvent.setup();
    installFakeApi({
      ...base(),
      "POST /admin/staff": problem(400, "PASSWORD_POLICY", { reason: "breached" }),
    });
    renderApp(<StaffPage />);
    await user.click(await screen.findByRole("button", { name: "افزودن کارمند" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("نام و نام خانوادگی"), "نام");
    await user.type(within(dialog).getByLabelText(/نام کاربری/), "a@example.org");
    await user.selectOptions(within(dialog).getByLabelText("نقش"), "support");
    await user.type(within(dialog).getByLabelText("رمز عبور موقت"), "password1234");
    await user.click(within(dialog).getByRole("button", { name: "ایجاد حساب" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "رایج یا در فهرست رمزهای افشاشده",
    );
  });

  it("changes a role: asks for a fresh code, then repeats the call with the same idempotency key", async () => {
    const user = userEvent.setup();
    let reauthed = false;
    const fake = installFakeApi({
      ...base(),
      "POST /admin/auth/reauth": () => {
        reauthed = true;
        return noContent();
      },
      "PUT /admin/staff/33333333-3333-4333-8333-333333333333/role": () =>
        reauthed ? json(member({ roleId: "auditor" })) : problem(403, "REAUTH_REQUIRED"),
    });
    renderApp(<StaffPage />);
    await user.click(await screen.findByRole("button", { name: "تغییر نقش" }));
    const dialog = await screen.findByRole("dialog", { name: "تغییر نقش علی پشتیبان" });
    await user.selectOptions(within(dialog).getByLabelText("نقش جدید"), "auditor");
    await user.click(within(dialog).getByRole("button", { name: "اعمال نقش" }));

    const reauth = await screen.findByRole("dialog", { name: "تأیید هویت مجدد" });
    await user.type(within(reauth).getByLabelText("کد تأیید"), "123456");
    await user.click(within(reauth).getByRole("button", { name: "تأیید" }));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("نقش تغییر کرد."));
    const puts = fake.calls.filter((c) => c.method === "PUT");
    expect(puts).toHaveLength(2);
    expect(puts[0]?.body).toEqual({ roleId: "auditor" });
    const keys = puts.map((c) => c.headers.get("idempotency-key"));
    expect(keys[0]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(keys[1]).toBe(keys[0]);
    expect(fake.calls.find((c) => c.path === "/admin/auth/reauth")?.body).toEqual({
      code: "123456",
    });
  });

  it("gives up cleanly when the re-authentication is cancelled", async () => {
    const user = userEvent.setup();
    const fake = installFakeApi({
      ...base(),
      "PUT /admin/staff/33333333-3333-4333-8333-333333333333/role": problem(403, "REAUTH_REQUIRED"),
    });
    renderApp(<StaffPage />);
    await user.click(await screen.findByRole("button", { name: "تغییر نقش" }));
    const dialog = await screen.findByRole("dialog", { name: "تغییر نقش علی پشتیبان" });
    await user.selectOptions(within(dialog).getByLabelText("نقش جدید"), "auditor");
    await user.click(within(dialog).getByRole("button", { name: "اعمال نقش" }));
    const reauth = await screen.findByRole("dialog", { name: "تأیید هویت مجدد" });
    await user.click(within(reauth).getByRole("button", { name: "انصراف" }));
    expect(
      await screen.findByText(/تأیید هویت خود را تأیید کنید|دوباره با کد تأیید/),
    ).toBeInTheDocument();
    expect(fake.calls.filter((c) => c.method === "PUT")).toHaveLength(1);
  });

  it("shows a wrong re-authentication code and lets the person retry", async () => {
    const user = userEvent.setup();
    installFakeApi({
      ...base(),
      "PUT /admin/staff/33333333-3333-4333-8333-333333333333/role": problem(403, "REAUTH_REQUIRED"),
      "POST /admin/auth/reauth": problem(401, "TOTP_INVALID"),
    });
    renderApp(<StaffPage />);
    await user.click(await screen.findByRole("button", { name: "تغییر نقش" }));
    const dialog = await screen.findByRole("dialog", { name: "تغییر نقش علی پشتیبان" });
    await user.selectOptions(within(dialog).getByLabelText("نقش جدید"), "auditor");
    await user.click(within(dialog).getByRole("button", { name: "اعمال نقش" }));
    const reauth = await screen.findByRole("dialog", { name: "تأیید هویت مجدد" });
    await user.type(within(reauth).getByLabelText("کد تأیید"), "000000");
    await user.click(within(reauth).getByRole("button", { name: "تأیید" }));
    expect(await within(reauth).findByRole("alert")).toHaveTextContent("کد واردشده صحیح نیست");
    expect(screen.getByRole("dialog", { name: "تأیید هویت مجدد" })).toBeInTheDocument();
  });

  it("shows the super-admin-only refusal for a role change", async () => {
    const user = userEvent.setup();
    installFakeApi({
      ...base(),
      "PUT /admin/staff/33333333-3333-4333-8333-333333333333/role": problem(403, "FORBIDDEN", {
        reason: "super_admin_only",
      }),
    });
    renderApp(<StaffPage />);
    await user.click(await screen.findByRole("button", { name: "تغییر نقش" }));
    const dialog = await screen.findByRole("dialog", { name: "تغییر نقش علی پشتیبان" });
    await user.selectOptions(within(dialog).getByLabelText("نقش جدید"), "auditor");
    await user.click(within(dialog).getByRole("button", { name: "اعمال نقش" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("فقط توسط مدیر سیستم");
  });

  it("disables a member after a confirmation, with an idempotency key", async () => {
    const user = userEvent.setup();
    const fake = installFakeApi({
      ...base(),
      "PATCH /admin/staff/33333333-3333-4333-8333-333333333333": json(
        member({ status: "disabled" }),
      ),
    });
    renderApp(<StaffPage />);
    await user.click(await screen.findByRole("button", { name: "غیرفعال‌سازی" }));
    const dialog = await screen.findByRole("dialog", { name: "غیرفعال‌سازی علی پشتیبان" });
    expect(dialog).toHaveTextContent("نشست‌های این کارمند بلافاصله بسته می‌شود");
    await user.click(within(dialog).getByRole("button", { name: "غیرفعال‌سازی" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("حساب غیرفعال شد."));
    const patch = fake.calls.find((c) => c.method === "PATCH");
    expect(patch?.body).toEqual({ status: "disabled" });
    expect(patch?.headers.get("idempotency-key")).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("generatePassword", () => {
  it("makes 16 characters from an unambiguous alphabet, differently every time", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const p = generatePassword();
      expect(p).toMatch(/^[abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789]{16}$/);
      seen.add(p);
    }
    expect(seen.size).toBe(50);
  });
});
