/**
 * Runs inside the browser page of the live passkey check. It is the stand-in for the API client of
 * Phase 12: a thin `fetch` layer (cookies, CSRF token, idempotency keys) that implements `PasskeyApi`, so the
 * REAL `features/auth/passkey.ts` runs against the REAL server. esbuild bundles it at test time.
 */
import {
  PasskeyCeremonyError,
  registerPasskey,
  signInWithPasskey,
  stepUpWithPasskey,
  type PasskeyApi,
  type StepUpPurpose,
} from "../src/features/auth/passkey";

declare const __API__: string;

let csrf = "";

export interface ApiFailure {
  status: number;
  code: string;
  params?: Record<string, unknown>;
}

async function call<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  // A JSON content type without a body is a 400 from Fastify, so it is only sent with one.
  const headers: Record<string, string> =
    body === undefined ? {} : { "content-type": "application/json" };
  if (csrf) headers["x-csrf-token"] = csrf;
  if (method !== "GET") headers["idempotency-key"] = crypto.randomUUID();
  const res = await fetch(`${__API__}${path}`, {
    method,
    credentials: "include",
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!res.ok) {
    const failure: ApiFailure = {
      status: res.status,
      code: String(json.code ?? "UNKNOWN"),
      ...(json.params ? { params: json.params as Record<string, unknown> } : {}),
    };
    throw failure;
  }
  return json as T;
}

const api: PasskeyApi = {
  registrationOptions: () => call("POST", "/me/passkeys/options"),
  register: async (body) => void (await call("POST", "/me/passkeys", body)),
  loginOptions: () => call("POST", "/auth/passkey/login/options"),
  login: async (body) => {
    const res = await call<{ csrfToken: string }>("POST", "/auth/passkey/login/verify", body);
    csrf = res.csrfToken;
  },
  stepUpOptions: (purpose) => call("POST", "/auth/step-up/passkey/options", { purpose }),
  stepUp: async (body) => void (await call("POST", "/auth/step-up/passkey", body)),
};

/** Everything the Playwright test can call. Each returns plain JSON or throws an `ApiFailure`. */
const kif = {
  csrf: async () => {
    csrf = (await call<{ csrfToken: string }>("GET", "/csrf")).csrfToken;
  },
  requestOtp: (phone: string) => call("POST", "/auth/otp/request", { phone }),
  verifyOtp: async (phone: string, code: string) => {
    const res = await call<{ csrfToken: string }>("POST", "/auth/otp/verify", { phone, code });
    csrf = res.csrfToken;
  },
  me: () => call<{ phone: string }>("GET", "/me"),
  logout: async () => {
    await call("POST", "/auth/logout");
    csrf = "";
    await kif.csrf();
  },
  requestStepUpOtp: (purpose: StepUpPurpose) =>
    call("POST", "/auth/step-up/otp/request", { purpose }),
  verifyStepUpOtp: (purpose: StepUpPurpose, code: string) =>
    call("POST", "/auth/step-up/otp", { purpose, code }),
  listPasskeys: () =>
    call<{ passkeys: Array<{ id: string; name: string }> }>("GET", "/me/passkeys"),
  deletePasskey: (id: string) => call("DELETE", `/me/passkeys/${id}`),
  registerPasskey: (name: string) => registerPasskey(api, name),
  signInWithPasskey: () => signInWithPasskey(api),
  stepUpWithPasskey: (purpose: StepUpPurpose) => stepUpWithPasskey(api, purpose),
};

export type KifName = keyof typeof kif;
export type Outcome =
  | { ok: true; value: unknown }
  | { ok: false; error: { code: string; status?: number; params?: Record<string, unknown> } };

/** Errors do not survive `page.evaluate`, so every call comes back as a plain outcome object. */
async function run(name: KifName, args: unknown[]): Promise<Outcome> {
  try {
    const value = await (kif[name] as (...a: unknown[]) => Promise<unknown>)(...args);
    return { ok: true, value: value ?? null };
  } catch (e) {
    if (e instanceof PasskeyCeremonyError)
      return { ok: false, error: { code: `CEREMONY_${e.kind}` } };
    const f = e as Partial<ApiFailure>;
    if (typeof f.code === "string") {
      return {
        ok: false,
        error: {
          code: f.code,
          ...(f.status ? { status: f.status } : {}),
          ...(f.params ? { params: f.params } : {}),
        },
      };
    }
    return { ok: false, error: { code: `ERROR: ${(e as Error).message}` } };
  }
}
(window as unknown as { kif: { run: typeof run } }).kif = { run };
