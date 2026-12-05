import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TransactionPage } from "@/features/transactions/TransactionPage";
import { expectNoAxeViolations } from "@/test/axe";
import { installFakeApi, json, ME, problem } from "@/test/fake-api";
import {
  adminTransaction,
  DISPUTE_ID,
  disputeDetail,
  disputeSummary,
  STAFF_ID,
  TX_REF,
  USER_ID,
} from "@/test/fixtures";
import { navigationMock, resetNavigation, router } from "@/test/navigation";
import { renderApp } from "@/test/render";
import { DisputePage } from "./DisputePage";
import { DisputesPage } from "./DisputesPage";

vi.mock("next/navigation", () => navigationMock);

beforeEach(() => resetNavigation("/disputes"));
afterEach(() => vi.unstubAllGlobals());

const SUPPORT = {
  ...ME,
  roleId: "support",
  permissions: ["users.read", "tx.read", "disputes.read", "disputes.manage"],
};
const AUDITOR = {
  ...ME,
  roleId: "auditor",
  permissions: ["users.read", "tx.read", "disputes.read"],
};

const detailRoutes = (me = SUPPORT) => ({
  "GET /admin/me": json(me),
  [`GET /admin/disputes/${DISPUTE_ID}`]: json(disputeDetail),
  "GET /admin/disputes/assignees": json({ assignees: [{ id: STAFF_ID, fullName: "علی پشتیبان" }] }),
});

describe("the case queue", () => {
  it("asks for open cases by default and keeps filters in the address", async () => {
    const user = userEvent.setup();
    const fake = installFakeApi({
      "GET /admin/me": json(SUPPORT),
      "GET /admin/disputes": json({ items: [disputeSummary], nextCursor: "next" }),
    });
    const { container } = renderApp(<DisputesPage />);
    expect(await screen.findByText("برداشت ناموفق")).toBeInTheDocument();
    const url = (fake.fetchMock.mock.calls.at(-1)?.[0] as Request).url;
    expect(url).toContain("/admin/disputes?status=active");
    expect(screen.getByRole("link", { name: "صفحه‌ی بعد" })).toHaveAttribute(
      "href",
      "/disputes?status=active&cursor=next",
    );
    await expectNoAxeViolations(container);
    await user.selectOptions(screen.getByRole("combobox", { name: "واگذاری" }), "me");
    expect(router.replace).toHaveBeenCalledWith("/disputes?status=active&assignee=me");
  });

  it("ignores a filter value from the address that does not exist", async () => {
    const fake = installFakeApi({
      "GET /admin/me": json(SUPPORT),
      "GET /admin/disputes": json({ items: [], nextCursor: null }),
    });
    renderApp(<DisputesPage status="DROP TABLE" assignee="everyone" />);
    expect(await screen.findByText("پرونده‌ای مطابق این شرایط وجود ندارد.")).toBeInTheDocument();
    const url = (fake.fetchMock.mock.calls.at(-1)?.[0] as Request).url;
    expect(new URL(url).search).toBe("?status=active");
  });
});

describe("one case", () => {
  it("offers exactly the moves the server allows, and needs a note to close", async () => {
    const user = userEvent.setup();
    const fake = installFakeApi({
      ...detailRoutes(),
      [`POST /admin/disputes/${DISPUTE_ID}/status`]: json(disputeDetail),
    });
    const { container } = renderApp(<DisputePage disputeId={DISPUTE_ID} />);
    expect(await screen.findByRole("heading", { level: 1, name: "پرونده‌ی ۱۲" })).toBeVisible();
    expect(screen.getAllByRole("button", { name: /^انتقال به/ }).map((b) => b.textContent)).toEqual(
      ["انتقال به «در حال بررسی»", "انتقال به «حل‌شده»"],
    );
    await expectNoAxeViolations(container);

    await user.click(screen.getByRole("button", { name: "انتقال به «حل‌شده»" }));
    const dialog = await screen.findByRole("dialog");
    const submit = within(dialog).getByRole("button", { name: "ثبت تغییر" });
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByRole("textbox", { name: "توضیح" }), "مبلغ بازگشت");
    await user.click(submit);
    await waitFor(() => expect(fake.calls.some((c) => c.method === "POST")).toBe(true));
    const sent = fake.calls.find((c) => c.method === "POST");
    expect(sent?.body).toEqual({
      from: "open",
      to: "resolved",
      visibility: "internal",
      note: "مبلغ بازگشت",
    });
    expect(sent?.headers.get("idempotency-key")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("says that a message to the customer is not delivered yet, and shows a stale-case refusal", async () => {
    const user = userEvent.setup();
    installFakeApi({
      ...detailRoutes(),
      [`POST /admin/disputes/${DISPUTE_ID}/notes`]: problem(409, "DISPUTE_STATE"),
    });
    renderApp(<DisputePage disputeId={DISPUTE_ID} />);
    await user.type(await screen.findByRole("textbox", { name: "متن" }), "سلام");
    await user.selectOptions(screen.getByRole("combobox", { name: "مخاطب" }), "customer");
    expect(screen.getByText(/اکنون چیزی برای کاربر ارسال نمی‌شود/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "افزودن" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("وضعیت پرونده تغییر کرده است");
    // What was typed is kept for another try.
    expect(screen.getByRole("textbox", { name: "متن" })).toHaveValue("سلام");
  });

  it("assigns a case", async () => {
    const user = userEvent.setup();
    const fake = installFakeApi({
      ...detailRoutes(),
      [`PUT /admin/disputes/${DISPUTE_ID}/assignee`]: json(disputeDetail),
    });
    renderApp(<DisputePage disputeId={DISPUTE_ID} />);
    await screen.findByRole("option", { name: "علی پشتیبان" });
    await user.selectOptions(screen.getByRole("combobox", { name: "مسئول" }), STAFF_ID);
    await user.click(screen.getByRole("button", { name: "ثبت مسئول" }));
    await waitFor(() => expect(fake.calls.some((c) => c.method === "PUT")).toBe(true));
    expect(fake.calls.find((c) => c.method === "PUT")?.body).toEqual({ assigneeId: STAFF_ID });
  });

  it("is read-only for a role without disputes.manage", async () => {
    const fake = installFakeApi(detailRoutes(AUDITOR));
    renderApp(<DisputePage disputeId={DISPUTE_ID} />);
    expect(await screen.findByText("ثبت پرونده")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^انتقال به/ })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(fake.calledPaths()).not.toContain("GET /admin/disputes/assignees");
  });
});

describe("one transaction", () => {
  it("shows both sides of the posting, read-only, and passes axe", async () => {
    installFakeApi({
      "GET /admin/me": json(SUPPORT),
      [`GET /admin/transactions/${TX_REF}`]: json(adminTransaction),
    });
    const { container } = renderApp(<TransactionPage txRef={TX_REF} />);
    expect(await screen.findByText("حساب سامانه")).toBeInTheDocument();
    expect(screen.getByText("−۵٬۰۰۰٬۰۰۰")).toBeInTheDocument();
    expect(screen.getByText("+۵٬۰۰۰٬۰۰۰")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "مشاهده‌ی کاربر" })).toHaveAttribute(
      "href",
      `/users/${USER_ID}`,
    );
    expect(screen.queryByRole("button")).toBeNull();
    await expectNoAxeViolations(container);
  });

  it("says when there is no such transaction", async () => {
    installFakeApi({
      "GET /admin/me": json(SUPPORT),
      "GET /admin/transactions/KF-ZZZZZZZZZZ": problem(404, "NOT_FOUND"),
    });
    renderApp(<TransactionPage txRef="KF-ZZZZZZZZZZ" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("مورد درخواستی پیدا نشد.");
  });
});
