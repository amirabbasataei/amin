import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "@/test/axe";
import { installFakeApi, json, ME, problem } from "@/test/fake-api";
import { BANK_ID, SESSION_ID, TX_REF, USER_ID, userDetail, userListItem } from "@/test/fixtures";
import { navigationMock, resetNavigation, router } from "@/test/navigation";
import { renderApp } from "@/test/render";
import { UserSearchProvider } from "./search-context";
import { UserPage } from "./UserPage";
import { UsersPage } from "./UsersPage";

vi.mock("next/navigation", () => navigationMock);

beforeEach(() => resetNavigation("/users"));
afterEach(() => vi.unstubAllGlobals());

const member = (roleId: string, permissions: string[]) => ({ ...ME, roleId, permissions });
const SUPPORT = member("support", [
  "users.read",
  "users.sessions.revoke",
  "tx.read",
  "disputes.read",
  "disputes.manage",
]);
const COMPLIANCE = member("compliance", [
  "users.read",
  "users.pii.reveal",
  "users.sessions.revoke",
  "audit.read",
]);
const AUDITOR = member("auditor", ["users.read", "tx.read", "disputes.read", "audit.read"]);

const list = (cursor?: string) => (
  <UserSearchProvider>
    <UsersPage cursor={cursor} />
  </UserSearchProvider>
);

const detailRoutes = (me = SUPPORT, detail: unknown = userDetail) => ({
  "GET /admin/me": json(me),
  [`GET /admin/users/${USER_ID}`]: json(detail),
});

describe("the users screen", () => {
  it("shows the newest customers masked, with a link to the next page, and passes axe", async () => {
    installFakeApi({
      "GET /admin/me": json(SUPPORT),
      "GET /admin/users": json({ items: [userListItem], nextCursor: "abc", searchedAs: null }),
    });
    const { container } = renderApp(list());
    expect(await screen.findByText("۰۹۱۲•••۴۵۶۷")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "صفحه‌ی بعد" })).toHaveAttribute(
      "href",
      "/users?cursor=abc",
    );
    expect(screen.getByRole("link", { name: "مشاهده‌ی کاربر ۰۹۱۲•••۴۵۶۷" })).toHaveAttribute(
      "href",
      `/users/${USER_ID}`,
    );
    await expectNoAxeViolations(container);
  });

  it("searches by what is typed without putting it in the address", async () => {
    const user = userEvent.setup();
    const fake = installFakeApi({
      "GET /admin/me": json(SUPPORT),
      "GET /admin/users": () =>
        json({ items: [userListItem], nextCursor: null, searchedAs: ["phone"] }),
    });
    renderApp(list());
    await screen.findByText("۰۹۱۲•••۴۵۶۷");
    await user.type(screen.getByRole("textbox", { name: "جستجوی کاربر" }), "09121234567");
    await user.click(screen.getByRole("button", { name: "جستجو" }));
    await waitFor(() => {
      const asked = fake.fetchMock.mock.calls.map((c) => (c[0] as Request).url);
      expect(asked.some((u) => u.endsWith("/admin/users?q=09121234567"))).toBe(true);
    });
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "پاک کردن جستجو" })).toBeInTheDocument();
  });

  it("says when the text is not a way to find a customer", async () => {
    const user = userEvent.setup();
    installFakeApi({
      "GET /admin/me": json(SUPPORT),
      "GET /admin/users": json({ items: [], nextCursor: null, searchedAs: [] }),
    });
    renderApp(list());
    await user.type(await screen.findByRole("textbox", { name: "جستجوی کاربر" }), "علی{Enter}");
    expect(await screen.findByText(/قالب عبارت جستجو شناخته نشد/)).toBeInTheDocument();
  });

  it("asks nothing of the API for a role without users.read", async () => {
    const fake = installFakeApi({ "GET /admin/me": json(member("config_admin", [])) });
    renderApp(list());
    expect(await screen.findByText("شما به این بخش دسترسی ندارید.")).toBeInTheDocument();
    expect(fake.calledPaths()).toEqual(["GET /admin/me"]);
  });
});

describe("the user view", () => {
  it("offers a support member no reveal at all, and passes axe", async () => {
    installFakeApi(detailRoutes());
    const { container } = renderApp(<UserPage userId={USER_ID} />);
    expect(await screen.findByRole("tab", { name: "پروفایل" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getAllByRole("tab")).toHaveLength(9);
    expect(screen.queryByRole("button", { name: /^نمایش/ })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it("lets the auditor view but not reveal or sign anyone out", async () => {
    installFakeApi(detailRoutes(AUDITOR, { ...userDetail, activity: [] }));
    renderApp(<UserPage userId={USER_ID} tab="sessions" />);
    expect(await screen.findByText("Firefox")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /خروج از همه|پایان نشست/ })).toBeNull();
    await userEvent.setup().click(screen.getByRole("tab", { name: "پروفایل" }));
    expect(screen.queryByRole("button", { name: /^نمایش/ })).toBeNull();
    expect(router.replace).toHaveBeenLastCalledWith(`/users/${USER_ID}`, { scroll: false });
  });

  it("reveals a field only after a reason, and drops the value when the tab is left", async () => {
    const user = userEvent.setup();
    const fake = installFakeApi({
      ...detailRoutes(COMPLIANCE, { ...userDetail, transactions: null, disputes: null }),
      [`POST /admin/users/${USER_ID}/reveal`]: json({ field: "phone", value: "09121234567" }),
    });
    const { client } = renderApp(<UserPage userId={USER_ID} />);
    await user.click(await screen.findByRole("button", { name: "نمایش شماره‌ی موبایل" }));
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "نمایش" });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByRole("textbox", { name: "دلیل نمایش" }), "تماس مشتری");
    await user.click(confirm);

    expect(await screen.findByText("۰۹۱۲۱۲۳۴۵۶۷")).toBeInTheDocument();
    const sent = fake.calls.find((c) => c.method === "POST");
    expect(sent?.body).toEqual({ field: "phone", reason: "تماس مشتری" });
    expect(sent?.headers.get("x-csrf-token")).toMatch(/^csrf-/);
    // The value is in no cache.
    expect(
      JSON.stringify([
        client
          .getQueryCache()
          .getAll()
          .map((q) => q.state.data),
        client
          .getMutationCache()
          .getAll()
          .map((m) => m.state.data),
      ]),
    ).not.toContain("09121234567");

    await user.click(screen.getByRole("tab", { name: "احراز هویت" }));
    await user.click(screen.getByRole("tab", { name: "پروفایل" }));
    expect(screen.queryByText("۰۹۱۲۱۲۳۴۵۶۷")).toBeNull();
  });

  it("reveals the IBAN of the chosen account, and shows a refusal in Persian", async () => {
    const user = userEvent.setup();
    const fake = installFakeApi({
      ...detailRoutes(COMPLIANCE),
      [`POST /admin/users/${USER_ID}/reveal`]: problem(403, "FORBIDDEN"),
    });
    renderApp(<UserPage userId={USER_ID} tab="banks" />);
    await user.click(await screen.findByRole("button", { name: /^نمایش شماره‌ی شبا/ }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), "بررسی واریز");
    await user.click(within(dialog).getByRole("button", { name: "نمایش" }));
    expect(
      await within(dialog).findByText("شما مجوز انجام این اقدام را ندارید."),
    ).toBeInTheDocument();
    expect(fake.calls.find((c) => c.method === "POST")?.body).toEqual({
      field: "iban",
      bankAccountId: BANK_ID,
      reason: "بررسی واریز",
    });
  });

  it("forces a logout with a reason and an idempotency key", async () => {
    const user = userEvent.setup();
    const fake = installFakeApi({
      ...detailRoutes(),
      [`DELETE /admin/users/${USER_ID}/sessions/${SESSION_ID}`]: json({ revoked: 1 }),
    });
    renderApp(<UserPage userId={USER_ID} tab="sessions" />);
    await user.click(await screen.findByRole("button", { name: "پایان نشست" }));
    const dialog = await screen.findByRole("dialog", { name: "پایان دادن به یک نشست" });
    await user.type(within(dialog).getByRole("textbox"), "گوشی گم شده");
    await user.click(within(dialog).getByRole("button", { name: "پایان نشست" }));
    expect(await screen.findByText("۱ نشست پایان یافت.")).toBeInTheDocument();
    const sent = fake.calls.find((c) => c.method === "DELETE");
    expect(sent?.body).toEqual({ reason: "گوشی گم شده" });
    expect(sent?.headers.get("idempotency-key")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("shows the wallet, the blocked amounts and the transactions the server sent", async () => {
    installFakeApi({
      ...detailRoutes(),
      [`GET /admin/users/${USER_ID}/transactions`]: json(userDetail.transactions),
    });
    const first = renderApp(<UserPage userId={USER_ID} tab="freezes" />);
    const table = await screen.findByRole("region", { name: "مسدودی‌ها" });
    expect(within(table).getByText("۱٬۰۰۰٬۰۰۰")).toBeInTheDocument();
    expect(within(table).queryByText("۴٬۰۰۰٬۰۰۰")).toBeNull();
    first.unmount();

    renderApp(<UserPage userId={USER_ID} tab="transactions" />);
    expect(await screen.findByRole("link", { name: TX_REF })).toHaveAttribute(
      "href",
      `/transactions/${TX_REF}`,
    );
    expect(screen.getByText("+۵٬۰۰۰٬۰۰۰")).toBeInTheDocument();
  });

  it("says plainly which sections the role may not read", async () => {
    const user = userEvent.setup();
    const fake = installFakeApi(
      detailRoutes(COMPLIANCE, { ...userDetail, transactions: null, disputes: null, activity: [] }),
    );
    renderApp(<UserPage userId={USER_ID} tab="transactions" />);
    expect(
      await screen.findByText("نقش شما اجازه‌ی مشاهده‌ی تراکنش‌ها را ندارد."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "لاگ" }));
    expect(screen.getByText("رویدادی ثبت نشده است.")).toBeInTheDocument();
    expect(fake.calledPaths()).not.toContain(`GET /admin/users/${USER_ID}/transactions`);
  });

  it("shows a reveal in the log in words", async () => {
    installFakeApi(
      detailRoutes(COMPLIANCE, {
        ...userDetail,
        activity: [
          {
            seq: "9",
            at: "2026-11-30T08:00:00.000Z",
            actorKind: "staff",
            actorName: "مریم انطباق",
            action: "pii.reveal",
            details: { field: "nationalId", reason: "درخواست قضایی" },
            ip: "10.0.0.5",
          },
        ],
      }),
    );
    renderApp(<UserPage userId={USER_ID} tab="activity" />);
    const row = (await screen.findByText("مریم انطباق")).closest("tr") as HTMLElement;
    expect(within(row).getByText("نمایش اطلاعات شخصی")).toBeInTheDocument();
    expect(row).toHaveTextContent("کد ملی. دلیل: درخواست قضایی");
  });
});
