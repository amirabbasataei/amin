import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api/client";
import { visibleNav } from "@/lib/nav";
import { expectNoAxeViolations } from "@/test/axe";
import { installFakeApi, json, ME, noContent, problem } from "@/test/fake-api";
import { navigationMock, nav, resetNavigation, router } from "@/test/navigation";
import { renderApp } from "@/test/render";
import { Dashboard } from "@/features/dashboard/Dashboard";
import { AppShell } from "./AppShell";

vi.mock("next/navigation", () => navigationMock);

beforeEach(() => resetNavigation("/"));
afterEach(() => vi.unstubAllGlobals());

const SUPPORT = {
  ...ME,
  roleId: "support",
  fullName: "کارشناس پشتیبانی",
  permissions: ["users.read", "tx.read", "disputes.read", "disputes.manage"],
};

const shell = () => (
  <AppShell>
    <Dashboard />
  </AppShell>
);

describe("navigation by permission", () => {
  it("shows the staff screen only to a role with staff.manage", async () => {
    installFakeApi({ "GET /admin/me": json(ME) });
    renderApp(shell());
    const nav = await screen.findByRole("navigation", { name: "منوی اصلی" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((a) => a.textContent),
    ).toEqual(["پیشخوان", "کارکنان و نقش‌ها", "حساب من"]);
  });

  it("hides it from a support member", async () => {
    installFakeApi({ "GET /admin/me": json(SUPPORT) });
    renderApp(shell());
    const nav = await screen.findByRole("navigation", { name: "منوی اصلی" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((a) => a.textContent),
    ).toEqual(["پیشخوان", "کاربران", "تراکنش‌ها", "پرونده‌ها", "حساب من"]);
    expect(within(nav).queryByRole("link", { name: "کارکنان و نقش‌ها" })).toBeNull();
  });

  it("marks the current page", async () => {
    nav.pathname = "/me";
    installFakeApi({ "GET /admin/me": json(ME) });
    renderApp(shell());
    const link = await screen.findByRole("link", { name: "حساب من" });
    expect(link).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "پیشخوان" })).not.toHaveAttribute("aria-current");
  });

  it("is a pure function of the permission list", () => {
    expect(visibleNav([]).map((i) => i.href)).toEqual(["/", "/me"]);
    expect(visibleNav(["staff.manage"]).map((i) => i.href)).toEqual(["/", "/staff", "/me"]);
    expect(visibleNav(["tx.read"]).map((i) => i.href)).toEqual(["/", "/transactions", "/me"]);
  });
});

describe("global search", () => {
  const search = async (text: string, permissions = SUPPORT.permissions) => {
    const user = userEvent.setup();
    installFakeApi({ "GET /admin/me": json({ ...SUPPORT, permissions }) });
    renderApp(shell());
    await user.type(
      await screen.findByRole("textbox", { name: "جستجوی کاربر یا تراکنش" }),
      `${text}{Enter}`,
    );
  };

  it("opens a transaction for a reference", async () => {
    await search("kf 7h2k 9qxm 4b");
    expect(router.push).toHaveBeenCalledWith("/transactions/kf7h2k9qxm4b");
  });

  it("takes anything else to the users screen, keeping the text out of the address", async () => {
    await search("09121234567");
    expect(router.push).toHaveBeenCalledWith("/users");
    expect(JSON.stringify(router.push.mock.calls)).not.toContain("0912");
  });

  it("is absent for a role that can look up neither", async () => {
    installFakeApi({ "GET /admin/me": json(ME) });
    renderApp(shell());
    await screen.findByText("مدیر آزمایشی");
    expect(screen.queryByRole("search")).toBeNull();
  });
});

describe("shell", () => {
  it("shows who is signed in, the environment banner and a skip link", async () => {
    installFakeApi({ "GET /admin/me": json(ME) });
    renderApp(shell());
    expect(await screen.findByText("مدیر آزمایشی")).toBeInTheDocument();
    expect(screen.getByText("مدیر سیستم")).toBeInTheDocument();
    // the test environment is built for staging
    expect(screen.getByTestId("env-banner")).toHaveTextContent("آزمایشی");
    expect(screen.getByRole("link", { name: "رفتن به محتوای اصلی" })).toHaveAttribute(
      "href",
      "#main",
    );
    expect(screen.getByRole("main")).toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    installFakeApi({ "GET /admin/me": json(ME) });
    const { container } = renderApp(shell());
    await screen.findByText("مدیر آزمایشی");
    await expectNoAxeViolations(container);
  });

  it("signs out on the server, clears the cache and goes to the login", async () => {
    const user = userEvent.setup();
    const fake = installFakeApi({
      "GET /admin/me": json(ME),
      "POST /admin/auth/logout": noContent(),
    });
    const { client } = renderApp(shell());
    await screen.findByText("مدیر آزمایشی");
    expect(client.getQueryCache().getAll().length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: "خروج" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login"));
    expect(fake.calledPaths()).toContain("POST /admin/auth/logout");
    // nothing about the member is kept (a disabled, empty query may remain; it never fetches)
    expect(
      client
        .getQueryCache()
        .getAll()
        .filter((q) => q.state.data !== undefined),
    ).toEqual([]);
    expect(fake.calledPaths().filter((p) => p === "GET /admin/me")).toHaveLength(1);
  });

  it("still goes to the login if the server cannot be reached on logout", async () => {
    const user = userEvent.setup();
    installFakeApi({
      "GET /admin/me": json(ME),
      "POST /admin/auth/logout": problem(500, "INTERNAL"),
    });
    renderApp(shell());
    await screen.findByText("مدیر آزمایشی");
    await user.click(screen.getByRole("button", { name: "خروج" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login"));
  });
});

describe("session handling", () => {
  it("sends a member without a session to the login", async () => {
    installFakeApi({ "GET /admin/me": problem(401, "UNAUTHENTICATED") });
    renderApp(shell());
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login?ended=1"));
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("sends a half-signed-in member to the code step", async () => {
    installFakeApi({ "GET /admin/me": problem(401, "TOTP_REQUIRED") });
    renderApp(shell());
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login/totp"));
  });

  it("redirects when a later request finds the session gone, and drops the cache", async () => {
    let calls = 0;
    installFakeApi({
      "GET /admin/me": () => (calls++ === 0 ? json(ME) : problem(401, "UNAUTHENTICATED")),
    });
    const { client } = renderApp(shell());
    await screen.findByText("مدیر آزمایشی");
    await client.refetchQueries({ queryKey: ["admin", "me"] });
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login?ended=1"));
    expect(client.getQueryCache().getAll()).toHaveLength(0);
  });

  it("removes its handler when it unmounts", async () => {
    installFakeApi({ "GET /admin/me": json(ME) });
    const { unmount } = renderApp(shell());
    await screen.findByText("مدیر آزمایشی");
    const handler = vi.fn();
    unmount();
    api.setSessionLostHandler(handler);
    expect(handler).not.toHaveBeenCalled();
  });

  it("shows a retryable error, not a redirect, for a server failure", async () => {
    installFakeApi({ "GET /admin/me": problem(500, "INTERNAL") });
    renderApp(shell());
    expect(await screen.findByRole("alert")).toHaveTextContent("خطای غیرمنتظره");
    expect(screen.getByRole("button", { name: "تلاش دوباره" })).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("keeps a member with a one-time password on the account page", async () => {
    nav.pathname = "/";
    installFakeApi({ "GET /admin/me": json({ ...ME, mustChangePassword: true }) });
    renderApp(shell());
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/me"));
    const menu = await screen.findByRole("navigation", { name: "منوی اصلی" });
    expect(
      within(menu)
        .getAllByRole("link")
        .map((a) => a.textContent),
    ).toEqual(["حساب من"]);
  });
});
