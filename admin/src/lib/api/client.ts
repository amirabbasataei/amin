import type { AdminPaths } from "@amin/contracts";
import createClient from "openapi-fetch";
import { env } from "@/lib/env";
import { ApiError, isSessionLost, problemToError } from "./problem";

/**
 * The only way the admin app talks to the API. Rules (DEVELOPMENT_PLAN.md Phase 8, FRONTEND_AUDIT_PLAN.md):
 *  - cookies are sent (`credentials: "include"`); the session itself is HttpOnly and never visible here;
 *  - every non-GET request carries `X-CSRF-Token`; the token is kept in memory only, fetched from
 *    `GET /admin/csrf`, replaced by the `csrfToken` that sign-in calls return, and dropped on a 401;
 *  - every request has a timeout; a failed POST is never retried automatically;
 *  - a problem+json answer becomes an `ApiError`; a 401 that means "no session" calls the registered handler
 *    (which sends the member to /login), while a wrong password or code stays an error for the form.
 * Pages and components do not import this file: they use the hooks in `features/*`.
 */
export interface ApiClientOptions {
  baseUrl: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * The generated types list `x-csrf-token` as a required header of every mutation. The real value is set by
 * the request middleware below (and overrides this one), so call sites spread this placeholder to satisfy
 * the types and never handle the token themselves.
 */
export const CSRF_PLACEHOLDER = { "x-csrf-token": "set-by-middleware" } as const;

export function createAdminApi({
  baseUrl,
  fetch: fetchImpl = (...args) => fetch(...args),
  timeoutMs = 15_000,
}: ApiClientOptions) {
  let csrfToken: string | null = null;
  let csrfInFlight: Promise<string> | null = null;
  let onSessionLost: ((e: ApiError) => void) | null = null;

  const timedFetch = async (request: Request): Promise<Response> => {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(timeoutMs)]);
    try {
      return await fetchImpl(new Request(request, { signal }));
    } catch (e) {
      if (e instanceof DOMException && e.name === "TimeoutError") {
        throw new ApiError(0, "TIMEOUT");
      }
      if (request.signal.aborted) throw e; // the caller cancelled: not a failure to report
      throw new ApiError(0, "NETWORK");
    }
  };

  const client = createClient<AdminPaths>({
    baseUrl,
    credentials: "include",
    fetch: timedFetch,
  });

  async function loadCsrf(): Promise<string> {
    const res = await client.GET("/admin/csrf");
    if (res.error || !res.data) {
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
    // The CSRF token is bound to the session: after a 401 or a refused token, ask for a fresh one next time.
    if (response.status === 401 || problem.code === "CSRF_INVALID") csrfToken = null;
    if (isSessionLost(problem)) onSessionLost?.(problem);
    throw problem;
  }

  return {
    client,
    call,
    /** Use the `csrfToken` a sign-in call returned (the previous one is bound to the old session). */
    setCsrfToken(token: string) {
      csrfToken = token;
    },
    clearCsrfToken() {
      csrfToken = null;
    },
    /** Register what happens when the session is gone (redirect to /login). One handler at a time. */
    setSessionLostHandler(handler: ((e: ApiError) => void) | null) {
      onSessionLost = handler;
    },
  };
}

export type AdminApi = ReturnType<typeof createAdminApi>;

/** The app-wide instance, pointed at `NEXT_PUBLIC_ADMIN_API_URL`. */
export const api: AdminApi = createAdminApi({ baseUrl: env.NEXT_PUBLIC_ADMIN_API_URL });
