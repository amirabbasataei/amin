import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const lib = vi.hoisted(() => ({ supported: true, startAuthentication: vi.fn() }));
vi.mock("@simplewebauthn/browser", () => ({
  browserSupportsWebAuthn: () => lib.supported,
  startRegistration: vi.fn(),
  startAuthentication: lib.startAuthentication,
}));

import { StepUpDialog, type StepUpApi } from "./StepUpDialog";

// jsdom has no native <dialog> modal behaviour.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

function api(overrides: Partial<StepUpApi> = {}): StepUpApi {
  return {
    requestOtp: vi.fn(async () => ({ resendAfterSeconds: 60 })),
    verifyOtp: vi.fn(async () => undefined),
    stepUpOptions: vi.fn(async () => ({
      challengeId: "step-1",
      options: { challenge: "c" } as never,
    })),
    stepUp: vi.fn(async () => undefined),
    ...overrides,
  };
}

beforeEach(() => {
  lib.supported = true;
  lib.startAuthentication.mockReset();
});

function open(a: StepUpApi, methods: Array<"otp" | "passkey"> = ["passkey", "otp"]) {
  const onDone = vi.fn();
  const onClose = vi.fn();
  render(
    <StepUpDialog
      open
      purpose="withdraw"
      methods={methods}
      api={a}
      onDone={onDone}
      onClose={onClose}
    />,
  );
  return { onDone, onClose };
}

describe("StepUpDialog", () => {
  it("explains why, and offers a passkey first when the account has one", () => {
    open(api());
    expect(screen.getByText(/برای برداشت/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "تأیید با اثرانگشت یا چهره" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "دریافت کد پیامکی" })).toBeInTheDocument();
  });

  it("offers only the SMS code when the account has no passkey, or the browser cannot", () => {
    open(api(), ["otp"]);
    expect(screen.queryByRole("button", { name: /اثرانگشت/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "دریافت کد پیامکی" })).toBeInTheDocument();
  });

  it("hides the passkey button when this browser has no WebAuthn", () => {
    lib.supported = false;
    open(api());
    expect(screen.queryByRole("button", { name: /اثرانگشت/ })).not.toBeInTheDocument();
  });

  it("finishes with a passkey: server challenge, browser ceremony, server check, then onDone", async () => {
    const a = api();
    lib.startAuthentication.mockResolvedValue({ id: "cred" });
    const { onDone } = open(a);

    fireEvent.click(screen.getByRole("button", { name: "تأیید با اثرانگشت یا چهره" }));

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(a.stepUpOptions).toHaveBeenCalledWith("withdraw");
    expect(a.stepUp).toHaveBeenCalledWith({
      purpose: "withdraw",
      challengeId: "step-1",
      credential: { id: "cred" },
    });
  });

  it("shows a message and does not finish when the person dismisses the passkey prompt", async () => {
    lib.startAuthentication.mockRejectedValue(
      Object.assign(new Error("x"), { name: "NotAllowedError" }),
    );
    const a = api();
    const { onDone } = open(a);

    fireEvent.click(screen.getByRole("button", { name: "تأیید با اثرانگشت یا چهره" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("تأیید انجام نشد");
    expect(a.stepUp).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    // The SMS route is still there.
    expect(screen.getByRole("button", { name: "دریافت کد پیامکی" })).toBeEnabled();
  });

  it("finishes with an SMS code", async () => {
    const a = api();
    const { onDone } = open(a, ["otp"]);

    fireEvent.click(screen.getByRole("button", { name: "دریافت کد پیامکی" }));
    const input = await screen.findByLabelText("کد ارسال‌شده به شماره‌ی شما");
    expect(a.requestOtp).toHaveBeenCalledWith("withdraw");
    expect(screen.getByRole("button", { name: "تأیید" })).toBeDisabled();

    fireEvent.change(input, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "تأیید" }));

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(a.verifyOtp).toHaveBeenCalledWith("withdraw", "123456");
  });

  it("shows how many tries are left after a wrong code, and stays open", async () => {
    const a = api({
      verifyOtp: vi.fn(async () => {
        throw { code: "OTP_INVALID", params: { attemptsLeft: 4 } };
      }),
    });
    const { onDone } = open(a, ["otp"]);
    fireEvent.click(screen.getByRole("button", { name: "دریافت کد پیامکی" }));
    fireEvent.change(await screen.findByLabelText("کد ارسال‌شده به شماره‌ی شما"), {
      target: { value: "000000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "تأیید" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("۴ بار دیگر");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("explains the wait when a code was asked for too soon", async () => {
    const a = api({
      requestOtp: vi.fn(async () => {
        throw { code: "RATE_LIMITED", params: { retryAfterSeconds: 42 } };
      }),
    });
    open(a, ["otp"]);
    fireEvent.click(screen.getByRole("button", { name: "دریافت کد پیامکی" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("۴۲ ثانیه");
  });

  it("ignores a second tap while the first attempt is running", async () => {
    let release: () => void = () => undefined;
    const a = api({
      requestOtp: vi.fn(
        () =>
          new Promise<{ resendAfterSeconds: number }>((resolve) => {
            release = () => resolve({ resendAfterSeconds: 60 });
          }),
      ),
    });
    open(a, ["otp"]);
    const button = screen.getByRole("button", { name: "دریافت کد پیامکی" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(a.requestOtp).toHaveBeenCalledTimes(1);
    release();
    await screen.findByLabelText("کد ارسال‌شده به شماره‌ی شما");
  });

  it("can be cancelled", () => {
    const { onClose } = open(api());
    fireEvent.click(screen.getByRole("button", { name: "انصراف" }));
    expect(onClose).toHaveBeenCalled();
  });
});
