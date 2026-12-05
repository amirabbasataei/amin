import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api/client";
import type { Topup } from "@/lib/api/types";
import { installFakeApi, json, problem, type RecordedCall } from "@/test/fake-api";
import { ASSETS, GOAL, pocket } from "@/test/fixtures";
import { installBrowserStubs, renderWithQueries } from "@/test/render";
import { leaveFor } from "./leave";
import { TopupReturn } from "./TopupReturn";
import { TopupScreen } from "./TopupScreen";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("./leave", () => ({ leaveFor: vi.fn() }));

beforeAll(installBrowserStubs);
beforeEach(() => {
  api.clearCsrfToken();
  vi.mocked(leaveFor).mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ID = "cccccccc-0000-4000-8000-000000000001";
const PAY = "http://localhost:4000/fake-psp/pay/Fabc";

const topup = (over: Partial<Topup> = {}): Topup => ({
  id: ID,
  status: "pending",
  amountMinor: "5000000",
  pocketId: pocket().id,
  createdAt: "2026-12-05T08:00:00.000Z",
  updatedAt: "2026-12-05T08:01:00.000Z",
  transactionRef: null,
  gatewayRefId: null,
  cardMasked: null,
  redirectUrl: null,
  ...over,
});

const reads = {
  "GET /pockets": json({ pockets: [pocket(), GOAL] }),
  "GET /assets": json({ assets: ASSETS }),
};
const started = (redirectUrl = PAY) => json({ topup: topup({ redirectUrl }), redirectUrl }, 201);
const keyOf = (c: RecordedCall | undefined) => c?.headers.get("idempotency-key");
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

async function review(amount = "5000000") {
  await screen.findByLabelText("واریز به");
  fireEvent.change(screen.getByLabelText("مبلغ"), { target: { value: amount } });
  click("ادامه");
  expect(screen.getByRole("heading", { name: "پیش از رفتن به درگاه" })).toBeInTheDocument();
}

describe("the top-up screen", () => {
  it("reviews, asks the server once and sends the browser to the gateway it names", async () => {
    const fake = installFakeApi({ ...reads, "POST /topups": started() });
    renderWithQueries(<TopupScreen />);
    await screen.findByLabelText("واریز به");
    expect(screen.getByRole("button", { name: "ادامه" })).toBeDisabled();
    await review();
    expect(screen.getByText("۵٬۰۰۰٬۰۰۰ ریال")).toBeInTheDocument();
    await act(async () => click("رفتن به درگاه"));

    await waitFor(() => expect(leaveFor).toHaveBeenCalledWith(PAY));
    const [sent] = fake.of("POST /topups");
    expect(sent?.body).toEqual({ pocketId: pocket().id, amountMinor: "5000000" });
    expect(keyOf(sent)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4/);
    // Still leaving: a second press sends nothing.
    expect(screen.getByRole("button", { name: "رفتن به درگاه" })).toBeDisabled();
    expect(fake.of("POST /topups")).toHaveLength(1);

    // The browser's "back" can bring the page back as it was left.
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    });
    expect(await screen.findByLabelText("واریز به")).toBeInTheDocument();
  });

  it("pays into the pocket the customer picks", async () => {
    const fake = installFakeApi({ ...reads, "POST /topups": started() });
    renderWithQueries(<TopupScreen />);
    fireEvent.change(await screen.findByLabelText("واریز به"), { target: { value: GOAL.id } });
    await review("20000");
    await act(async () => click("رفتن به درگاه"));
    await waitFor(() => expect(fake.of("POST /topups")).toHaveLength(1));
    expect(fake.of("POST /topups")[0]?.body).toEqual({ pocketId: GOAL.id, amountMinor: "20000" });
  });

  it.each([
    [
      problem(403, "DAILY_LIMIT", { scope: "tx", left: "1000000", kyc: 1 }),
      "از سقف تراکنش امروز ۱٬۰۰۰٬۰۰۰ ریال مانده است.",
    ],
    [
      problem(422, "AMOUNT_OUT_OF_RANGE", { minMinor: "10000", maxMinor: "1000000000" }),
      "مبلغ باید بین ۱۰٬۰۰۰ ریال و ۱٬۰۰۰٬۰۰۰٬۰۰۰ ریال باشد.",
    ],
    [problem(403, "KYC_REQUIRED", { required: 1, current: 0 }), "سطح فعلی شما «تأیید نشده» است."],
    [problem(503, "PSP_UNAVAILABLE"), "درگاه به درخواست ما پاسخ نداد."],
  ])("shows the server's refusal and starts a new intent after editing", async (answer, text) => {
    const fake = installFakeApi({ ...reads, "POST /topups": answer });
    renderWithQueries(<TopupScreen />);
    await review();
    await act(async () => click("رفتن به درگاه"));
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(leaveFor).not.toHaveBeenCalled();
    click("تغییر اطلاعات");
    await review();
    await act(async () => click("رفتن به درگاه"));
    await waitFor(() => expect(fake.of("POST /topups")).toHaveLength(2));
    const [first, second] = fake.of("POST /topups");
    expect(keyOf(second)).not.toBe(keyOf(first));
  });

  it("does not follow an address that is not https", async () => {
    installFakeApi({ ...reads, "POST /topups": started("http://pay.example/x") });
    renderWithQueries(<TopupScreen />);
    await review();
    await act(async () => click("رفتن به درگاه"));
    expect(await screen.findByRole("alert")).toHaveTextContent("درگاه پرداخت در دسترس نیست");
    expect(leaveFor).not.toHaveBeenCalled();
  });
});

describe("coming back from the gateway", () => {
  it("shows the receipt of a credited top-up", async () => {
    installFakeApi({
      ...reads,
      [`GET /topups/${ID}`]: json(
        topup({
          status: "succeeded",
          transactionRef: "KF-7H2K9QXM4B",
          gatewayRefId: "201",
          cardMasked: "502229******1234",
        }),
      ),
    });
    renderWithQueries(<TopupReturn id={ID} />);
    expect(await screen.findByRole("heading", { name: "حساب شما شارژ شد" })).toBeInTheDocument();
    expect(screen.getByText("KF-7H2K9QXM4B")).toBeInTheDocument();
    expect(screen.getByText("502229******1234")).toBeInTheDocument();
    expect(screen.getByText("کیف اصلی")).toBeInTheDocument();
  });

  it("keeps asking while it is pending, until the server says it succeeded", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let asked = 0;
    const fake = installFakeApi({
      ...reads,
      [`GET /topups/${ID}`]: () => json(topup({ status: asked++ ? "succeeded" : "pending" })),
    });
    renderWithQueries(<TopupReturn id={ID} />);
    expect(
      await screen.findByRole("heading", { name: "در انتظار تأیید بانک" }),
    ).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(await screen.findByRole("heading", { name: "حساب شما شارژ شد" })).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(fake.of(`GET /topups/${ID}`)).toHaveLength(2);
  });

  it.each([
    ["cancelled", "پرداخت لغو شد"],
    ["failed", "پرداخت انجام نشد"],
    ["expired", "مهلت پرداخت تمام شد"],
    ["needs_review", "این پرداخت در حال بررسی است"],
  ] as const)("explains a %s top-up in three parts", async (status, title) => {
    installFakeApi({ ...reads, [`GET /topups/${ID}`]: json(topup({ status })) });
    renderWithQueries(<TopupReturn id={ID} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(title);
    expect(screen.getByRole("alert")).toHaveTextContent("پول شما الان کجاست");
    expect(screen.getByText(ID)).toBeInTheDocument();
  });

  it("says so when the top-up is not the customer's", async () => {
    installFakeApi({ ...reads, [`GET /topups/${ID}`]: problem(404, "NOT_FOUND") });
    renderWithQueries(<TopupReturn id={ID} />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(
      await screen.findByText(/\u067e\u06cc\u062f\u0627 \u0646\u0634\u062f/),
    ).toBeInTheDocument();
  });

  it("asks nothing when the address names no top-up", () => {
    const fake = installFakeApi(reads);
    renderWithQueries(<TopupReturn id={null} />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/activity");
    expect(fake.calls).toHaveLength(0);
  });
});
