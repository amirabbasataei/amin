import type { PublicPaths } from "@amin/contracts";
import createClient from "openapi-fetch";
import { env } from "@/lib/env";
import { ApiError, isSessionLost, problemToError } from "./problem";

/**
 * The only way the customer app talks to the API (FRONTEND_AUDIT_PLAN.md Phase 3). Rules:
 *  - cookies are sent (`credentials: "include"`); the session is HttpOnly and never visible to this code;
 *  - every non-GET request carries `X-CSRF-Token`; the token is kept in memory only, fetched from
 *    `GET /csrf`, replaced by the `csrfToken` a sign-in returns, and dropped on a 401;
 *  - a mutation carries the `Idempotency-Key` of the intent it belongs to (the caller makes it, see
 *    `lib/use-intent-key.ts`); this file never invents one, or a retry would not be recognised;
 *  - every request has a timeout and a failed POST is never retried automatically;
 *  - a problem+json answer becomes an `ApiError`; a 401 `UNAUTHENTICATED` also calls the registered handler
 *    (the app shell sends the customer to /login). A step-up request or a wrong code stays an ordinary error.
 * Pages and `components/ui` do not import this file: they use the hooks in `features/*`.
 */
export interface ApiClientOptions {
  baseUrl: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * The generated types list `x-csrf-token` as a required header of every mutation. The real value is set by
 * the request middleware (and overrides this one), so call sites use these helpers and never see the token.
 */
export const CSRF_PLACEHOLDER = { "x-csrf-token": "set-by-middleware" } as const;

/** Header params of a mutation that takes an idempotency key (a UUID v4 per intent). */
export const intentHeaders = (key: string) =>
  ({ ...CSRF_PLACEHOLDER, "idempotency-key": key }) as const;

export function createPublicApi({
  baseUrl,
  fetch: fetchImpl = (...args) => fetch(...args),
  timeoutMs = 15_000,
}: ApiClientOptions) {
  let csrfToken: string | null = null;
  let csrfInFlight: Promise<string> | null = null;
  let onSessionLost: ((e: ApiError) => void) | null = null;

  const timedFetch = async (request: Request): Promise<Response> => {
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), timeoutMs);
    const signal = AbortSignal.any([request.signal, timeout.signal]);
    try {
      return await fetchImpl(new Request(request, { signal }));
    } catch (e) {
      if (timeout.signal.aborted) throw new ApiError(0, "TIMEOUT");
      if (request.signal.aborted) throw e; // the caller cancelled: not a failure to report
      throw new ApiError(0, "NETWORK");
    } finally {
      clearTimeout(timer);
    }
  };

  const client = createClient<PublicPaths>({
    baseUrl,
    credentials: "include",
    fetch: timedFetch,
  });

  async function loadCsrf(): Promise<string> {
    const res = await client.GET("/csrf");
    if (!res.response.ok || !res.data) {
      throw problemToError(
        res.response.status,
        res.error,
        res.response.headers.get("x-request-id"),
      );
    }
    csrfToken = res.data.csrfToken;
    return csrfToken;
  }

  async function ensureCsrf(): Promise<string> {
    if (csrfToken) return csrfToken;
    csrfInFlight ??= loadCsrf().finally(() => {
      csrfInFlight = null;
    });
    return csrfInFlight;
  }

  client.use({
    async onRequest({ request }) {
      if (SAFE_METHODS.has(request.method)) return undefined;
      request.headers.set("x-csrf-token", await ensureCsrf());
      return request;
    },
  });

  /**
   * Await an openapi-fetch call and return its data; throw an `ApiError` otherwise. A 204 resolves to
   * `undefined`.
   */
  async function call<T>(
    request: Promise<{ data?: T; error?: unknown; response: Response }>,
  ): Promise<T> {
    const { data, error, response } = await request;
    if (response.ok) return data as T;
    const problem = problemToError(response.status, error, response.headers.get("x-request-id"));
    // The CSRF token is bound to the session: after a lost session or a refused token, ask for a new one.
    if (problem.code === "CSRF_INVALID") csrfToken = null;
    if (isSessionLost(problem)) {
      csrfToken = null;
      onSessionLost?.(problem);
    }
    throw problem;
  }

  return {
    client,
    call,
    /** Use the `csrfToken` a sign-in call returned (the previous one is bound to the old session). */
    setCsrfToken(token: string) {
      csrfToken = token;
    },
    /** Forget the token; the next mutation asks for a fresh one. */
    clearCsrfToken() {
      csrfToken = null;
    },
    /** Register what happens when the session is gone (redirect to /login). One handler at a time. */
    setSessionLostHandler(handler: ((e: ApiError) => void) | null) {
      onSessionLost = handler;
    },
  };
}

export type PublicApi = ReturnType<typeof createPublicApi>;

/** The app-wide instance, pointed at `NEXT_PUBLIC_API_URL`. */
export const api: PublicApi = createPublicApi({ baseUrl: env.NEXT_PUBLIC_API_URL });
