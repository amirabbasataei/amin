import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BankAccounts } from "@/features/banking/BankAccounts";
import { VerifyScreen } from "@/features/kyc/VerifyScreen";
import { PocketDetail } from "@/features/pockets/PocketDetail";
import { api } from "@/lib/api/client";
import { installFakeApi, json, noContent, problem, type RecordedCall } from "@/test/fake-api";
import { ASSETS, emptyWallet, GOAL } from "@/test/fixtures";
import { installBrowserStubs, renderWithQueries } from "@/test/render";

beforeAll(installBrowserStubs);
beforeEach(() => api.clearCsrfToken());
afterEach(() => vi.unstubAllGlobals());

const keyOf = (c: RecordedCall | undefined) => c?.headers.get("idempotency-key");

const stepUp = {
  "POST /auth/step-up/otp/request": json({ expiresInSeconds: 120, resendAfterSeconds: 60 }, 202),
  "POST /auth/step-up/otp": json({ purpose: "x", validUntil: "2026-12-04T10:00:00.000Z" }),
};

async function passStepUp() {
  fireEvent.click(await screen.findByRole("button", { name: "دریافت کد پیامکی" }));
  fireEvent.change(await screen.findByLabelText("کد ارسال‌شده به شماره‌ی شما"), {
    target: { value: "123456" },
  });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "تأیید" })));
}

describe("locking a pocket", () => {
  const routes = {
    "GET /pockets": json({ pockets: [GOAL] }),
    "GET /wallet": json(emptyWallet),
    "GET /assets": json({ assets: ASSETS }),
    "GET /transactions": json({ items: [], nextCursor: null }),
    ...stepUp,
  };

  async function confirmLock() {
    fireEvent.click(await screen.findByRole("button", { name: "قفل کردن" }));
    fireEvent.click(screen.getByRole("button", { name: "۳ ماه" }));
    expect(screen.getByText(/برگشت‌پذیر\s+نیست/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "تأیید و قفل" }));
  }

  it("asks for a step-up and then repeats the very same request", async () => {
    const fake = installFakeApi(routes);
    let attempts = 0;
    fake.set(`POST /pockets/${GOAL.id}/lock`, () =>
      attempts++ === 0
        ? problem(401, "STEP_UP_REQUIRED", { purpose: "pocket_lock", methods: ["otp"] })
        : json(GOAL),
    );
    renderWithQueries(<PocketDetail id={GOAL.id} />);
    await confirmLock();
    await passStepUp();

    await waitFor(() => expect(fake.of(`POST /pockets/${GOAL.id}/lock`)).toHaveLength(2));
    const [first, second] = fake.of(`POST /pockets/${GOAL.id}/lock`);
    expect(keyOf(second)).toBe(keyOf(first));
    expect(second?.body).toEqual(first?.body);
    expect(fake.of("POST /auth/step-up/otp")[0]?.body).toEqual({
      purpose: "pocket_lock",
      code: "123456",
    });
  });

  it("does nothing, and complains about nothing, when the step-up is cancelled", async () => {
    const fake = installFakeApi(routes);
    fake.set(
      `POST /pockets/${GOAL.id}/lock`,
      problem(401, "STEP_UP_REQUIRED", { purpose: "pocket_lock", methods: ["otp"] }),
    );
    renderWithQueries(<PocketDetail id={GOAL.id} />);
    await confirmLock();
    await screen.findByRole("button", { name: "دریافت کد پیامکی" });
    const dialog = screen.getByRole("dialog");
    await act(async () =>
      fireEvent.click(
        [...dialog.querySelectorAll("button")].find((b) => b.textContent === "انصراف") as Element,
      ),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(fake.of(`POST /pockets/${GOAL.id}/lock`)).toHaveLength(1);
  });

  it("shows why the server refuses instead of offering the lock", async () => {
    installFakeApi({
      ...routes,
      "GET /pockets": json({
        pockets: [
          {
            ...GOAL,
            allowedActions: [
              { action: "lock", allowed: false, reason: { code: "KYC_REQUIRED", params: {} } },
            ],
          },
        ],
      }),
    });
    renderWithQueries(<PocketDetail id={GOAL.id} />);
    expect(await screen.findByText(/اول احراز هویت را کامل کنید/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "قفل کردن" })).not.toBeInTheDocument();
  });
});

describe("bank accounts", () => {
  const account = {
    id: "cccccccc-0000-4000-8000-000000000001",
    iban: "IR12****…3456",
    bankCode: "054",
    bankName: "بانک پارسیان",
    ownerName: "علی رضایی",
    verifiedAt: "2026-12-01T08:00:00.000Z",
    createdAt: "2026-12-01T08:00:00.000Z",
  };

  it("sends only the IBAN and explains a refusal; there is no 'verify' button", async () => {
    const fake = installFakeApi({
      "GET /bank-accounts": json({ bankAccounts: [] }),
      "POST /bank-accounts": problem(422, "BANK_OWNER_MISMATCH"),
    });
    renderWithQueries(<BankAccounts verified />);
    fireEvent.change(await screen.findByLabelText("شماره‌ی شبا"), {
      target: { value: "ir۱۲ 0540 1051 8000 0000 0000 01" },
    });
    fireEvent.click(screen.getByRole("button", { name: "افزودن حساب" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("به نام شما نیست");
    expect(fake.of("POST /bank-accounts")[0]?.body).toEqual({
      iban: "IR120540105180000000000001",
    });
    expect(screen.queryByRole("button", { name: "تأیید حساب" })).not.toBeInTheDocument();
  });

  it("removes an account after a step-up, with one idempotency key", async () => {
    const fake = installFakeApi({
      "GET /bank-accounts": json({ bankAccounts: [account] }),
      ...stepUp,
    });
    let attempts = 0;
    fake.set(`DELETE /bank-accounts/${account.id}`, () =>
      attempts++ === 0
        ? problem(401, "STEP_UP_REQUIRED", { purpose: "bank_account", methods: ["otp"] })
        : noContent(),
    );
    renderWithQueries(<BankAccounts verified />);
    fireEvent.click(await screen.findByRole("button", { name: "حذف" }));
    await passStepUp();
    await waitFor(() => expect(fake.of(`DELETE /bank-accounts/${account.id}`)).toHaveLength(2));
    const [first, second] = fake.of(`DELETE /bank-accounts/${account.id}`);
    expect(keyOf(second)).toBe(keyOf(first));
  });
});

describe("identity verification", () => {
  const status = (level: number) => ({
    level,
    identity: { verified: level > 0, nationalId: null, firstName: null, lastName: null },
    nextLevel: level + 1,
    canStartNext: true,
    cases: [],
  });
  const limits = {
    level: 0,
    perTxMinor: null,
    dailyTxMinor: "0",
    dailyWithdrawMinor: "0",
    effectiveFrom: null,
  };

  it("sends the national ID and birth date; the level changes only when the server says so", async () => {
    const fake = installFakeApi({
      "GET /kyc": json(status(0)),
      "GET /me/limits": json(limits),
      "POST /kyc/identity": problem(422, "KYC_IDENTITY_MISMATCH"),
    });
    renderWithQueries(<VerifyScreen />);
    fireEvent.change(await screen.findByLabelText("کد ملی"), {
      target: { value: "۱۲۳۴۵۶۷۸۹۱" },
    });
    fireEvent.change(screen.getByLabelText("روز تولد"), { target: { value: "۱۷" } });
    fireEvent.change(screen.getByLabelText("ماه تولد"), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("سال تولد"), { target: { value: "۱۳۷۰" } });
    fireEvent.click(screen.getByRole("button", { name: "تأیید هویت" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("به نام صاحب این شماره‌ی موبایل");
    expect(fake.of("POST /kyc/identity")[0]?.body).toEqual({
      nationalId: "1234567891",
      birthDate: { year: 1370, month: 5, day: 17 },
    });
    expect(screen.queryByRole("button", { name: "تکمیل این سطح" })).not.toBeInTheDocument();
  });

  it("opens a provider case for level 2", async () => {
    const fake = installFakeApi({
      "GET /kyc": json(status(1)),
      "GET /me/limits": json({ ...limits, level: 1, dailyTxMinor: "50000000" }),
      "POST /kyc/2/start": json({ case: {} }, 201),
    });
    renderWithQueries(<VerifyScreen />);
    expect(await screen.findByText("۵۰٬۰۰۰٬۰۰۰ ریال")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "شروع این سطح" }));
    await waitFor(() => expect(fake.of("POST /kyc/2/start")).toHaveLength(1));
  });
});
