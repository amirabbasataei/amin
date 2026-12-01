import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "@/test/axe";
import { installFakeApi, json, ME, problem } from "@/test/fake-api";
import { navigationMock, resetNavigation, router } from "@/test/navigation";
import { renderApp } from "@/test/render";
import { EnrollFlow } from "./EnrollFlow";
import { LoginForm } from "./LoginForm";
import { TotpForm } from "./TotpForm";

vi.mock("next/navigation", () => navigationMock);

beforeEach(() => resetNavigation("/login"));
afterEach(() => vi.unstubAllGlobals());

const notSignedIn = { "GET /admin/me": problem(401, "UNAUTHENTICATED") };

describe("login (step 1)", () => {
  it("sends the password and goes to the code step", async () => {
    const user = userEvent.setup();
    const fake = installFakeApi({
      ...notSignedIn,
      "POST /admin/auth/login": json({
        next: "totp",
        mustChangePassword: false,
        csrfToken: "csrf-session",
      }),
    });
    renderApp(<LoginForm ended={false} />);

    await user.type(screen.getByLabelText("نام کاربری"), "  admin@example.org ");
    await user.type(screen.getByLabelText("رمز عبور"), "S3cret-Passphrase!");
    await user.click(screen.getByRole("button", { name: "ادامه" }));

    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/login/totp"));
    const post = fake.calls.find((c) => c.path === "/admin/auth/login");
    expect(post?.body).toEqual({ login: "admin@example.org", password: "S3cret-Passphrase!" });
    expect(post?.headers.get("x-csrf-token")).toBe("csrf-1");
  });

  it("goes to enrolment on a first sign-in", async () => {
    const user = userEvent.setup();
    installFakeApi({
      ...notSignedIn,
      "POST /admin/auth/login": json({ next: "enroll", mustChangePassword: true, csrfToken: "c" }),
    });
    renderApp(<LoginForm ended={false} />);
    await user.type(screen.getByLabelText("نام کاربری"), "new@example.org");
    await user.type(screen.getByLabelText("رمز عبور"), "one-time-password");
    await user.click(screen.getByRole("button", { name: "ادامه" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/enroll"));
  });

  it("shows the Persian message for a wrong password and stays on the page", async () => {
    const user = userEvent.setup();
    installFakeApi({
      ...notSignedIn,
      "POST /admin/auth/login": problem(401, "INVALID_CREDENTIALS"),
    });
    renderApp(<LoginForm ended={false} />);
    await user.type(screen.getByLabelText("نام کاربری"), "admin@example.org");
    await user.type(screen.getByLabelText("رمز عبور"), "wrong-wrong-wrong");
    await user.click(screen.getByRole("button", { name: "ادامه" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("نام کاربری یا رمز عبور صحیح نیست.");
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("explains a lockout", async () => {
    const user = userEvent.setup();
    installFakeApi({
      ...notSignedIn,
      "POST /admin/auth/login": problem(429, "STAFF_LOCKED", { retryAfterSeconds: 900 }),
    });
    renderApp(<LoginForm ended={false} />);
    await user.type(screen.getByLabelText("نام کاربری"), "a@example.org");
    await user.type(screen.getByLabelText("رمز عبور"), "x");
    await user.click(screen.getByRole("button", { name: "ادامه" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("۱۵ دقیقه");
  });

  it("says why the member is back at the login after a lost session", () => {
    installFakeApi(notSignedIn);
    renderApp(<LoginForm ended />);
    expect(screen.getByRole("status")).toHaveTextContent("نشست شما پایان یافته است");
  });

  it("skips the form for a member who is already signed in", async () => {
    installFakeApi({ "GET /admin/me": json(ME) });
    renderApp(<LoginForm ended={false} />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
  });

  it("keeps a member with a one-time password on their account page", async () => {
    installFakeApi({ "GET /admin/me": json({ ...ME, mustChangePassword: true }) });
    renderApp(<LoginForm ended={false} />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/me"));
  });

  it("has no axe violations and starts with the login field focused", async () => {
    installFakeApi(notSignedIn);
    const { container } = renderApp(<LoginForm ended={false} />);
    expect(screen.getByLabelText("نام کاربری")).toHaveFocus();
    await expectNoAxeViolations(container);
  });

  it("has Persian, right-to-left text and LTR credentials fields", () => {
    installFakeApi(notSignedIn);
    renderApp(<LoginForm ended={false} />);
    expect(screen.getByLabelText("نام کاربری")).toHaveAttribute("dir", "ltr");
    expect(screen.getByLabelText("رمز عبور")).toHaveAttribute("type", "password");
    expect(screen.getByLabelText("رمز عبور")).toHaveAttribute("autocomplete", "current-password");
  });
});

describe("TOTP (step 2)", () => {
  it("signs in with the authenticator code, accepting Persian digits", async () => {
    const user = userEvent.setup();
    const fake = installFakeApi({
      "POST /admin/auth/totp": json({
        mustChangePassword: false,
        recoveryCodesLeft: 10,
        csrfToken: "csrf-verified",
      }),
    });
    renderApp(<TotpForm />);
    await user.type(screen.getByLabelText("کد ۶ رقمی"), "۱۲۳ ۴۵۶");
    await user.click(screen.getByRole("button", { name: "ورود" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
    expect(fake.calls.find((c) => c.path === "/admin/auth/totp")?.body).toEqual({ code: "123456" });
  });

  it("sends a member with a one-time password to their account page", async () => {
    const user = userEvent.setup();
    installFakeApi({
      "POST /admin/auth/totp": json({
        mustChangePassword: true,
        recoveryCodesLeft: 10,
        csrfToken: "c",
      }),
    });
    renderApp(<TotpForm />);
    await user.type(screen.getByLabelText("کد ۶ رقمی"), "123456");
    await user.click(screen.getByRole("button", { name: "ورود" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/me"));
  });

  it("switches to a recovery code", async () => {
    const user = userEvent.setup();
    const fake = installFakeApi({
      "POST /admin/auth/totp": json({
        mustChangePassword: false,
        recoveryCodesLeft: 9,
        csrfToken: "c",
      }),
    });
    renderApp(<TotpForm />);
    await user.click(screen.getByRole("button", { name: "کد بازیابی دارم" }));
    await user.type(screen.getByLabelText("کد بازیابی"), "abcde-fghjk");
    await user.click(screen.getByRole("button", { name: "ورود" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
    expect(fake.calls.find((c) => c.path === "/admin/auth/totp")?.body).toEqual({
      code: "abcde-fghjk",
    });
  });

  it("shows a wrong code as an error and does not navigate", async () => {
    const user = userEvent.setup();
    installFakeApi({ "POST /admin/auth/totp": problem(401, "TOTP_INVALID") });
    renderApp(<TotpForm />);
    await user.type(screen.getByLabelText("کد ۶ رقمی"), "000000");
    await user.click(screen.getByRole("button", { name: "ورود" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("کد واردشده صحیح نیست");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("goes back to the password step when the five minutes ran out", async () => {
    const user = userEvent.setup();
    installFakeApi({ "POST /admin/auth/totp": problem(401, "UNAUTHENTICATED") });
    renderApp(<TotpForm />);
    await user.type(screen.getByLabelText("کد ۶ رقمی"), "123456");
    await user.click(screen.getByRole("button", { name: "ورود" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login?ended=1"));
  });

  it("has no axe violations", async () => {
    installFakeApi({});
    const { container } = renderApp(<TotpForm />);
    await expectNoAxeViolations(container);
  });
});

describe("enrolment", () => {
  const start = {
    "POST /admin/auth/enroll": json({
      secret: "JBSWY3DPEHPK3PXP",
      otpauthUri: "otpauth://totp/Amin:admin%40example.org?secret=JBSWY3DPEHPK3PXP&issuer=Amin",
    }),
  };
  const CODES = Array.from({ length: 10 }, (_, i) => `abcd${i}-fghj${i}`);

  it("does not create a secret until the person asks", () => {
    const fake = installFakeApi(start);
    renderApp(<EnrollFlow />);
    expect(fake.calls.filter((c) => c.path === "/admin/auth/enroll")).toHaveLength(0);
  });

  it("walks through QR, confirmation and the one-time recovery codes", async () => {
    const user = userEvent.setup();
    const fake = installFakeApi({
      ...start,
      "POST /admin/auth/enroll/confirm": json({
        recoveryCodes: CODES,
        mustChangePassword: true,
        csrfToken: "c2",
      }),
    });
    const { container } = renderApp(<EnrollFlow />);

    await user.click(screen.getByRole("button", { name: "شروع راه‌اندازی" }));
    // the QR is drawn locally from the otpauth URI; the secret is available for manual entry
    expect(
      await screen.findByRole("img", { name: "کد QR برای برنامه‌ی احراز هویت" }),
    ).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("JBSWY3DPEHPK3PXP")).toBeInTheDocument();

    await user.type(screen.getByLabelText("کد ۶ رقمی"), "654321");
    await user.click(screen.getByRole("button", { name: "تأیید و فعال‌سازی" }));

    expect(await screen.findByRole("heading", { name: "کدهای بازیابی" })).toBeInTheDocument();
    for (const code of CODES) expect(screen.getByText(code)).toBeInTheDocument();
    // the secret is gone from the page once enrolment is confirmed
    expect(screen.queryByText("JBSWY3DPEHPK3PXP")).toBeNull();
    expect(fake.calls.find((c) => c.path === "/admin/auth/enroll/confirm")?.body).toEqual({
      code: "654321",
    });

    // continuing needs the explicit "I saved them"
    const go = screen.getByRole("button", { name: "ادامه به پنل" });
    expect(go).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: /ذخیره کرده‌ام/ }));
    await user.click(go);
    expect(router.replace).toHaveBeenCalledWith("/me");
  });

  it("keeps the secret screen and shows the error for a wrong confirmation code", async () => {
    const user = userEvent.setup();
    installFakeApi({ ...start, "POST /admin/auth/enroll/confirm": problem(401, "TOTP_INVALID") });
    renderApp(<EnrollFlow />);
    await user.click(screen.getByRole("button", { name: "شروع راه‌اندازی" }));
    await user.type(await screen.findByLabelText("کد ۶ رقمی"), "111111");
    await user.click(screen.getByRole("button", { name: "تأیید و فعال‌سازی" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("کد واردشده صحیح نیست");
    expect(screen.getByRole("img", { name: /QR/ })).toBeInTheDocument();
  });

  it("does not write the secret or the codes to browser storage", async () => {
    const user = userEvent.setup();
    installFakeApi({
      ...start,
      "POST /admin/auth/enroll/confirm": json({
        recoveryCodes: CODES,
        mustChangePassword: false,
        csrfToken: "c",
      }),
    });
    renderApp(<EnrollFlow />);
    await user.click(screen.getByRole("button", { name: "شروع راه‌اندازی" }));
    await user.type(await screen.findByLabelText("کد ۶ رقمی"), "654321");
    await user.click(screen.getByRole("button", { name: "تأیید و فعال‌سازی" }));
    await screen.findByRole("heading", { name: "کدهای بازیابی" });
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(document.cookie).toBe("");
  });

  it("has no axe violations on the QR step", async () => {
    const user = userEvent.setup();
    installFakeApi(start);
    const { container } = renderApp(<EnrollFlow />);
    await user.click(screen.getByRole("button", { name: "شروع راه‌اندازی" }));
    await screen.findByRole("img", { name: /QR/ });
    await expectNoAxeViolations(container);
  });
});
