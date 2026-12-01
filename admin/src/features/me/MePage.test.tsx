import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "@/test/axe";
import { installFakeApi, json, ME, noContent, problem } from "@/test/fake-api";
import { navigationMock, resetNavigation } from "@/test/navigation";
import { renderApp } from "@/test/render";
import { MePage } from "./MePage";

vi.mock("next/navigation", () => navigationMock);

beforeEach(() => resetNavigation("/me"));
afterEach(() => vi.unstubAllGlobals());

describe("MePage", () => {
  it("shows the profile and the session in Jalali time, and has no axe violations", async () => {
    installFakeApi({ "GET /admin/me": json(ME) });
    const { container } = renderApp(<MePage />);
    expect(await screen.findByText("admin@example.org")).toBeInTheDocument();
    expect(screen.getByText("مدیر سیستم")).toBeInTheDocument();
    expect(screen.getByText("۱۵ دقیقه")).toBeInTheDocument();
    expect(screen.getByText("۹ آذر ۱۴۰۵، ۱۱:۳۰")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("explains a one-time password and hides the recovery codes until it is replaced", async () => {
    installFakeApi({ "GET /admin/me": json({ ...ME, mustChangePassword: true }) });
    renderApp(<MePage />);
    expect(await screen.findByText(/رمز عبور موقت شما باید پیش از ادامه/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "ساخت کدهای بازیابی جدید" })).toBeNull();
  });

  it("will not send a new password until the repeat matches", async () => {
    const user = userEvent.setup();
    installFakeApi({ "GET /admin/me": json(ME) });
    renderApp(<MePage />);
    await user.type(await screen.findByLabelText("رمز عبور فعلی"), "old-password-1234");
    await user.type(screen.getByLabelText("رمز عبور جدید"), "a-new-long-passphrase");
    await user.type(screen.getByLabelText("تکرار رمز عبور جدید"), "a-new-long-pass");
    expect(screen.getByText("رمز جدید و تکرار آن یکسان نیست.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "تغییر رمز عبور" })).toBeDisabled();
  });

  it("changes the password and clears the fields", async () => {
    const user = userEvent.setup();
    const fake = installFakeApi({
      "GET /admin/me": json(ME),
      "POST /admin/me/password": noContent(),
    });
    renderApp(<MePage />);
    await user.type(await screen.findByLabelText("رمز عبور فعلی"), "old-password-1234");
    await user.type(screen.getByLabelText("رمز عبور جدید"), "a-new-long-passphrase");
    await user.type(screen.getByLabelText("تکرار رمز عبور جدید"), "a-new-long-passphrase");
    await user.click(screen.getByRole("button", { name: "تغییر رمز عبور" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("رمز عبور تغییر کرد."),
    );
    expect(fake.calls.find((c) => c.path === "/admin/me/password")?.body).toEqual({
      currentPassword: "old-password-1234",
      newPassword: "a-new-long-passphrase",
    });
    expect(screen.getByLabelText("رمز عبور فعلی")).toHaveValue("");
    expect(screen.getByLabelText("رمز عبور جدید")).toHaveValue("");
  });

  it("shows the policy reason when the new password is refused", async () => {
    const user = userEvent.setup();
    installFakeApi({
      "GET /admin/me": json(ME),
      "POST /admin/me/password": problem(400, "PASSWORD_POLICY", { reason: "too_short" }),
    });
    renderApp(<MePage />);
    await user.type(await screen.findByLabelText("رمز عبور فعلی"), "old-password-1234");
    await user.type(screen.getByLabelText("رمز عبور جدید"), "short");
    await user.type(screen.getByLabelText("تکرار رمز عبور جدید"), "short");
    await user.click(screen.getByRole("button", { name: "تغییر رمز عبور" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("دست‌کم ۱۲ نویسه");
    expect(screen.getByLabelText("رمز عبور فعلی")).toHaveValue("old-password-1234");
  });

  it("makes new recovery codes after a re-authentication and shows them once", async () => {
    const user = userEvent.setup();
    let reauthed = false;
    installFakeApi({
      "GET /admin/me": json(ME),
      "POST /admin/auth/reauth": () => {
        reauthed = true;
        return noContent();
      },
      "POST /admin/me/recovery-codes": () =>
        reauthed
          ? json({ recoveryCodes: ["aaaaa-bbbbb", "ccccc-ddddd"] })
          : problem(403, "REAUTH_REQUIRED"),
    });
    renderApp(<MePage />);
    await user.click(await screen.findByRole("button", { name: "ساخت کدهای بازیابی جدید" }));
    await user.type(await screen.findByLabelText("کد تأیید"), "123456");
    await user.click(screen.getByRole("button", { name: "تأیید" }));
    expect(await screen.findByText("aaaaa-bbbbb")).toBeInTheDocument();
    expect(screen.getByText("ccccc-ddddd")).toBeInTheDocument();
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });
});
