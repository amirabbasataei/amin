import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api/client";
import { LEGACY_STORAGE_KEY } from "@/lib/legacy-storage";
import { installFakeApi, json, noContent, problem } from "@/test/fake-api";
import { ASSETS, emptyWallet, GOAL, holding, ME, pocket, transaction } from "@/test/fixtures";
import { installBrowserStubs, renderWithQueries } from "@/test/render";

const nav = vi.hoisted(() => ({ path: "/home", push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  usePathname: () => nav.path,
  useParams: () => ({}),
}));

import { TransactionDetail } from "@/features/activity/TransactionDetail";
import { HomeScreen } from "@/features/wallet/HomeScreen";
import AppShell from "./AppShell";
import { Providers } from "./Providers";

beforeAll(installBrowserStubs);
beforeEach(() => {
  nav.path = "/home";
  nav.replace.mockReset();
  api.clearCsrfToken();
  localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

const wallet = {
  "GET /me": json(ME),
  "GET /assets": json({ assets: ASSETS }),
  "GET /pockets": json({ pockets: [pocket(), GOAL] }),
  "GET /wallet": json(emptyWallet),
  "GET /transactions": json({ items: [], nextCursor: null }),
};

const home = () =>
  renderWithQueries(
    <AppShell>
      <HomeScreen />
    </AppShell>,
  );

describe("the signed-in shell", () => {
  it("shows a new customer their real, empty wallet", async () => {
    installFakeApi(wallet);
    home();
    await waitFor(() => expect(screen.getByTestId("wallet-total")).toHaveTextContent("۰"));
    expect(await screen.findByText("هنوز تراکنشی ندارید.")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "سفر" })).toHaveAttribute(
      "href",
      `/pockets/${GOAL.id}`,
    );
    expect(screen.queryByText(/نمونه‌اند/)).not.toBeInTheDocument();
  });

  it("shows the totals the server computed, and says when they are incomplete", async () => {
    installFakeApi({
      ...wallet,
      "GET /wallet": json({
        totals: { ...emptyWallet.totals, totalMinor: "1234567", complete: false },
        holdings: [
          holding({ amountMinor: "1234567", valueMinor: "1234567" }),
          holding({ id: "h2", assetId: "usd", amountMinor: "150", valueMinor: null }),
        ],
      }),
      "GET /transactions": json({ items: [transaction()], nextCursor: null }),
    });
    home();
    await waitFor(() => expect(screen.getByTestId("wallet-total")).toHaveTextContent("۱٬۲۳۴٬۵۶۷"));
    expect(screen.getByText(/هنوز قیمت ندارند/)).toBeInTheDocument();
    // 150 minor units of a two-decimal asset.
    expect(screen.getByText("۱٫۵")).toBeInTheDocument();
    expect(await screen.findByText("+۲٬۵۰۰٬۰۰۰ ریال")).toBeInTheDocument();
  });

  it("sends a visitor without a session to /login", async () => {
    installFakeApi({ "GET /me": problem(401, "UNAUTHENTICATED") });
    home();
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/login"));
    expect(screen.queryByText("مجموع همه‌ی دارایی‌ها و جیب‌ها")).not.toBeInTheDocument();
  });

  it("sends the customer to /login when the session ends on a later call", async () => {
    installFakeApi({ ...wallet, "GET /wallet": problem(401, "UNAUTHENTICATED") });
    const { queryClient } = home();
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/login"));
    expect(queryClient.getQueryData(["me"])).toBeUndefined();
  });

  it("offers a retry, not the login page, when the API cannot be reached", async () => {
    const fake = installFakeApi({ "GET /me": problem(503, "INTERNAL") });
    home();
    const retry = await screen.findByRole("button", { name: "تلاش دوباره" });
    expect(nav.replace).not.toHaveBeenCalled();
    fake.set("GET /me", json(ME));
    for (const [route, response] of Object.entries(wallet)) fake.set(route, response);
    await act(async () => fireEvent.click(retry));
    expect(await screen.findByTestId("wallet-total")).toBeInTheDocument();
  });

  it("signing out ends the session on the server and empties the cache", async () => {
    const fake = installFakeApi({ ...wallet, "POST /auth/logout": noContent() });
    const { queryClient } = home();
    await screen.findByTestId("wallet-total");
    fireEvent.click(screen.getAllByRole("button", { name: /۰۹۱۲/ })[0] as HTMLElement);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "خروج از حساب" })));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/"));
    expect(nav.replace).not.toHaveBeenCalledWith("/login");
    expect(fake.of("POST /auth/logout")).toHaveLength(1);
    expect(fake.of("GET /me")).toHaveLength(1);
    // Nothing of the session is left (the shell's disabled "me" query may exist, but holds nothing).
    const held = queryClient.getQueryCache().getAll();
    expect(held.filter((q) => q.state.data !== undefined)).toEqual([]);
  });

  it("says so on the screens that still run on sample data", async () => {
    nav.path = "/withdraw";
    installFakeApi(wallet);
    renderWithQueries(
      <AppShell>
        <p>برداشت</p>
      </AppShell>,
    );
    expect(await screen.findByText(/هیچ پولی جابه‌جا\s+نمی‌شود/)).toBeInTheDocument();
  });

  it("removes what an earlier build left in the browser", () => {
    localStorage.setItem(LEGACY_STORAGE_KEY, '{"userName":"x"}');
    renderWithQueries(<Providers>ok</Providers>);
    expect(localStorage).toHaveLength(0);
  });
});

describe("one transaction", () => {
  it("shows the customer's entries by reference", async () => {
    installFakeApi({ ...wallet, "GET /transactions/KF-7H2K9QXM4B": json(transaction()) });
    renderWithQueries(<TransactionDetail txRef="KF-7H2K9QXM4B" />);
    expect(await screen.findByText("+۲٬۵۰۰٬۰۰۰ ریال")).toBeInTheDocument();
    expect(screen.getByText("KF-7H2K9QXM4B")).toBeInTheDocument();
  });

  it("answers a reference that is not theirs with 'not found'", async () => {
    installFakeApi({ ...wallet, "GET /transactions/KF-ZZZZZZZZZZ": problem(404, "NOT_FOUND") });
    renderWithQueries(<TransactionDetail txRef="KF-ZZZZZZZZZZ" />);
    expect(await screen.findByText("این تراکنش پیدا نشد.")).toBeInTheDocument();
  });
});
