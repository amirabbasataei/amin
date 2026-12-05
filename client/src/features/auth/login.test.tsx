import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api/client";
import { installFakeApi, json, problem } from "@/test/fake-api";
import { ME } from "@/test/fixtures";
import { renderWithQueries } from "@/test/render";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

import { LoginForm } from "./LoginForm";
import { LoginGate } from "./LoginGate";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

beforeEach(() => {
  router.replace.mockReset();
  api.clearCsrfToken();
});
afterEach(() => vi.unstubAllGlobals());

const login = () =>
  renderWithQueries(
    <LoginGate>
      <LoginForm />
    </LoginGate>,
  );

async function askForCode() {
  fireEvent.change(await screen.findByLabelText("شماره‌ی موبایل"), {
    target: { value: "09121234567" },
  });
  fireEvent.click(screen.getByRole("button", { name: "ادامه" }));
  return screen.findByLabelText(/کد ارسال‌شده به/);
}

describe("sign-in over the API", () => {
  it("asks the server for a code, verifies it there and goes home; nothing is stored", async () => {
    const fake = installFakeApi({
      "GET /me": problem(401, "UNAUTHENTICATED"),
      "POST /auth/otp/request": json({ expiresInSeconds: 120, resendAfterSeconds: 60 }, 202),
      "POST /auth/otp/verify": json({ user: ME, csrfToken: "after-sign-in" }),
    });
    const { queryClient } = login();
    const code = await askForCode();

    const request = fake.of("POST /auth/otp/request")[0];
    expect(request?.body).toEqual({ phone: "09121234567" });
    expect(request?.headers.get("idempotency-key")).toMatch(UUID);
    expect(request?.headers.get("x-csrf-token")).toBe("csrf-1");
    // The server's cooldown is what the resend button counts down.
    expect(screen.getByRole("button", { name: /ارسال دوباره تا/ })).toBeDisabled();

    fireEvent.change(code, { target: { value: "۱۲۳۴۵۶" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "ورود" })));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/home"));
    expect(fake.of("POST /auth/otp/verify")[0]?.body).toEqual({
      phone: "09121234567",
      code: "۱۲۳۴۵۶",
    });
    expect(queryClient.getQueryData(["me"])).toEqual(ME);
    expect(localStorage).toHaveLength(0);
    expect(sessionStorage).toHaveLength(0);
  });

  it("any code is not accepted: a wrong one stays on the form with the tries left", async () => {
    installFakeApi({
      "GET /me": problem(401, "UNAUTHENTICATED"),
      "POST /auth/otp/request": json({ expiresInSeconds: 120, resendAfterSeconds: 60 }, 202),
      "POST /auth/otp/verify": problem(400, "OTP_INVALID", { attemptsLeft: 3 }),
    });
    login();
    fireEvent.change(await askForCode(), { target: { value: "000000" } });
    fireEvent.click(screen.getByRole("button", { name: "ورود" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("۳ بار دیگر");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("explains a number the server does not take, and offers no unproven legacy link", async () => {
    installFakeApi({
      "GET /me": problem(401, "UNAUTHENTICATED"),
      "POST /auth/otp/request": problem(400, "VALIDATION"),
    });
    login();
    fireEvent.change(await screen.findByLabelText("شماره‌ی موبایل"), {
      target: { value: "02112345678" },
    });
    fireEvent.click(screen.getByRole("button", { name: "ادامه" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("شماره‌ی موبایل درست نیست");
    expect(screen.queryByRole("button", { name: "حساب قبلی دارم" })).not.toBeInTheDocument();
  });

  it("sends someone who is already signed in home", async () => {
    installFakeApi({ "GET /me": json(ME) });
    login();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/home"));
    expect(screen.queryByLabelText("شماره‌ی موبایل")).not.toBeInTheDocument();
  });
});
