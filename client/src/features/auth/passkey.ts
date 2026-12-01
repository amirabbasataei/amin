import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/browser";

/**
 * Passkeys (audit A7, A8). The browser only runs the ceremony: the server makes the challenge, the server
 * checks the signature and the origin, and the server stores the public key. Nothing here decides whether
 * a passkey is valid and nothing about a passkey is kept in the browser.
 *
 * The functions take a `PasskeyApi` so this file never touches the network itself; the API client of
 * Phase 12 implements it over `POST /auth/passkey/login/*`, `/me/passkeys*` and `/auth/step-up/passkey*`.
 */

/** Server-made options plus the id to send back with the browser's answer (single use, 5 minutes). */
export interface Challenge<O> {
  challengeId: string;
  options: O;
}

export type StepUpPurpose =
  "withdraw" | "bank_account" | "passkey" | "gift" | "org_withdraw" | "pocket_lock";

export interface PasskeyApi {
  /** Needs a fresh step-up for `passkey`. */
  registrationOptions(): Promise<Challenge<PublicKeyCredentialCreationOptionsJSON>>;
  register(body: {
    challengeId: string;
    credential: RegistrationResponseJSON;
    name?: string;
  }): Promise<void>;
  /** Public: the passkey is the first factor. The server starts the session. */
  loginOptions(): Promise<Challenge<PublicKeyCredentialRequestOptionsJSON>>;
  login(body: { challengeId: string; credential: AuthenticationResponseJSON }): Promise<void>;
  stepUpOptions(purpose: StepUpPurpose): Promise<Challenge<PublicKeyCredentialRequestOptionsJSON>>;
  stepUp(body: {
    purpose: StepUpPurpose;
    challengeId: string;
    credential: AuthenticationResponseJSON;
  }): Promise<void>;
}

/** Why a ceremony did not finish, in terms the screen can act on. API errors pass through untouched. */
export class PasskeyCeremonyError extends Error {
  constructor(
    readonly kind: "unsupported" | "cancelled" | "already_registered" | "failed",
    options?: { cause?: unknown },
  ) {
    super(`passkey ceremony: ${kind}`, options);
    this.name = "PasskeyCeremonyError";
  }
}

export const passkeysSupported = (): boolean => browserSupportsWebAuthn();

/** Runs one browser ceremony and sorts its failures into `PasskeyCeremonyError` kinds. */
async function ceremony<T>(run: () => Promise<T>): Promise<T> {
  if (!browserSupportsWebAuthn()) throw new PasskeyCeremonyError("unsupported");
  try {
    return await run();
  } catch (error) {
    const e = error as { name?: string; code?: string; cause?: { name?: string } };
    if (e.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") {
      throw new PasskeyCeremonyError("already_registered", { cause: error });
    }
    // Dismissing the system prompt, timing out and "no passkey here" all surface as NotAllowedError.
    if (
      e.name === "NotAllowedError" ||
      e.cause?.name === "NotAllowedError" ||
      e.name === "AbortError"
    ) {
      throw new PasskeyCeremonyError("cancelled", { cause: error });
    }
    throw new PasskeyCeremonyError("failed", { cause: error });
  }
}

/** Adds a passkey to the signed-in account. The caller has passed a step-up for `passkey`. */
export async function registerPasskey(api: PasskeyApi, name?: string): Promise<void> {
  const { challengeId, options } = await api.registrationOptions();
  const credential = await ceremony(() => startRegistration({ optionsJSON: options }));
  await api.register({ challengeId, credential, ...(name ? { name } : {}) });
}

/** Signs in with a passkey; the server verifies the signature and starts the session. */
export async function signInWithPasskey(api: PasskeyApi): Promise<void> {
  const { challengeId, options } = await api.loginOptions();
  const credential = await ceremony(() => startAuthentication({ optionsJSON: options }));
  await api.login({ challengeId, credential });
}

/** Proves it is the account's owner again, with a passkey, for one purpose. */
export async function stepUpWithPasskey(
  api: Pick<PasskeyApi, "stepUpOptions" | "stepUp">,
  purpose: StepUpPurpose,
): Promise<void> {
  const { challengeId, options } = await api.stepUpOptions(purpose);
  const credential = await ceremony(() => startAuthentication({ optionsJSON: options }));
  await api.stepUp({ purpose, challengeId, credential });
}
