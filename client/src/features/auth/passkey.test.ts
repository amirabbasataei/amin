import { beforeEach, describe, expect, it, vi } from "vitest";
import { authProblemText } from "./auth-problems";

const lib = vi.hoisted(() => ({
  supported: true,
  startRegistration: vi.fn(),
  startAuthentication: vi.fn(),
}));
vi.mock("@simplewebauthn/browser", () => ({
  browserSupportsWebAuthn: () => lib.supported,
  startRegistration: lib.startRegistration,
  startAuthentication: lib.startAuthentication,
}));

import {
  PasskeyCeremonyError,
  registerPasskey,
  signInWithPasskey,
  stepUpWithPasskey,
  type PasskeyApi,
} from "./passkey";

const creationOptions = { challenge: "c1", rp: { name: "Kif" } };
const requestOptions = { challenge: "c2", rpId: "localhost" };

function fakeApi(): PasskeyApi {
  return {
    registrationOptions: vi.fn(async () => ({
      challengeId: "reg-1",
      options: creationOptions as never,
    })),
    register: vi.fn(async () => undefined),
    loginOptions: vi.fn(async () => ({ challengeId: "login-1", options: requestOptions as never })),
    login: vi.fn(async () => undefined),
    stepUpOptions: vi.fn(async () => ({ challengeId: "step-1", options: requestOptions as never })),
    stepUp: vi.fn(async () => undefined),
  };
}

beforeEach(() => {
  lib.supported = true;
  lib.startRegistration.mockReset();
  lib.startAuthentication.mockReset();
});

describe("passkey ceremonies", () => {
  it("registers with the options the server made and sends the browser's answer back", async () => {
    const api = fakeApi();
    const credential = { id: "cred", response: {} };
    lib.startRegistration.mockResolvedValue(credential);

    await registerPasskey(api, "iPhone");

    expect(lib.startRegistration).toHaveBeenCalledWith({ optionsJSON: creationOptions });
    expect(api.register).toHaveBeenCalledWith({
      challengeId: "reg-1",
      credential,
      name: "iPhone",
    });
  });

  it("signs in with server options and lets the server verify (the browser decides nothing)", async () => {
    const api = fakeApi();
    const credential = { id: "cred", response: { signature: "s" } };
    lib.startAuthentication.mockResolvedValue(credential);

    await signInWithPasskey(api);

    expect(lib.startAuthentication).toHaveBeenCalledWith({ optionsJSON: requestOptions });
    expect(api.login).toHaveBeenCalledWith({ challengeId: "login-1", credential });
  });

  it("steps up for one purpose", async () => {
    const api = fakeApi();
    lib.startAuthentication.mockResolvedValue({ id: "cred" });

    await stepUpWithPasskey(api, "withdraw");

    expect(api.stepUpOptions).toHaveBeenCalledWith("withdraw");
    expect(api.stepUp).toHaveBeenCalledWith({
      purpose: "withdraw",
      challengeId: "step-1",
      credential: { id: "cred" },
    });
  });

  it("does not call the server's verify when the person dismisses the prompt", async () => {
    const api = fakeApi();
    lib.startAuthentication.mockRejectedValue(
      Object.assign(new Error("denied"), { name: "NotAllowedError" }),
    );
    await expect(signInWithPasskey(api)).rejects.toMatchObject({ kind: "cancelled" });
    expect(api.login).not.toHaveBeenCalled();
  });

  it("reports a wrapped NotAllowedError (the library's own error type) as cancelled", async () => {
    lib.startAuthentication.mockRejectedValue(
      Object.assign(new Error("wrapped"), {
        name: "WebAuthnError",
        code: "ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY",
        cause: { name: "NotAllowedError" },
      }),
    );
    await expect(stepUpWithPasskey(fakeApi(), "gift")).rejects.toMatchObject({ kind: "cancelled" });
  });

  it("tells a device that is already registered apart from other failures", async () => {
    lib.startRegistration.mockRejectedValue(
      Object.assign(new Error("dup"), { code: "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED" }),
    );
    await expect(registerPasskey(fakeApi())).rejects.toMatchObject({ kind: "already_registered" });

    lib.startRegistration.mockRejectedValue(new Error("boom"));
    await expect(registerPasskey(fakeApi())).rejects.toMatchObject({ kind: "failed" });
  });

  it("stops before any ceremony when the browser has no WebAuthn", async () => {
    lib.supported = false;
    await expect(signInWithPasskey(fakeApi())).rejects.toBeInstanceOf(PasskeyCeremonyError);
    expect(lib.startAuthentication).not.toHaveBeenCalled();
  });

  it("lets the server's refusal through untouched", async () => {
    const api = fakeApi();
    lib.startAuthentication.mockResolvedValue({ id: "cred" });
    const refusal = { code: "PASSKEY_INVALID", status: 400 };
    vi.mocked(api.login).mockRejectedValue(refusal);
    await expect(signInWithPasskey(api)).rejects.toBe(refusal);
  });

  it("keeps no passkey data in the browser", async () => {
    const api = fakeApi();
    lib.startRegistration.mockResolvedValue({ id: "cred" });
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    await registerPasskey(api);
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });
});

describe("authProblemText", () => {
  it("shows the attempts left for a wrong code, and the wait for a lockout", () => {
    expect(authProblemText({ code: "OTP_INVALID", params: { attemptsLeft: 3 } })).toContain("۳");
    expect(authProblemText({ code: "OTP_LOCKED", params: { retryAfterSeconds: 900 } })).toContain(
      "۱۵ دقیقه",
    );
    expect(authProblemText({ code: "RATE_LIMITED", params: { retryAfterSeconds: 30 } })).toContain(
      "۳۰ ثانیه",
    );
  });

  it("has copy for every ceremony failure and a fallback for anything unknown", () => {
    for (const kind of ["unsupported", "cancelled", "already_registered", "failed"] as const) {
      expect(authProblemText(new PasskeyCeremonyError(kind)).length).toBeGreaterThan(10);
    }
    expect(authProblemText({ code: "PASSKEY_INVALID" })).toContain("تأیید نشد");
    expect(authProblemText(new Error("secret internal detail"))).toBe(
      "انجام نشد. دوباره امتحان کنید.",
    );
  });
});
