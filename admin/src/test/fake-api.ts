import { vi } from "vitest";

/**
 * A fetch-level stand-in for the admin API, used by tests only (never shipped: failure states are simulated in
 * test files). Routes are keyed `"METHOD /path"`. `GET /admin/csrf` is answered unless a test overrides it.
 * An unmatched request answers 500 with a body that names it, so a missing route fails loudly.
 */
export interface RecordedCall {
  method: string;
  path: string;
  headers: Headers;
  body: unknown;
}

type Handler = (call: RecordedCall) => Response | Promise<Response>;

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "x-request-id": "req-test" },
  });

export const noContent = () => new Response(null, { status: 204 });

export const problem = (status: number, code: string, params: Record<string, unknown> = {}) =>
  new Response(
    JSON.stringify({
      type: "about:blank",
      title: code,
      status,
      code,
      params,
      requestId: "req-test",
    }),
    { status, headers: { "content-type": "application/problem+json" } },
  );

export function installFakeApi(routes: Record<string, Handler | Response>) {
  const calls: RecordedCall[] = [];
  let csrfCounter = 0;
  const table: Record<string, Handler | Response> = {
    "GET /admin/csrf": () => json({ csrfToken: `csrf-${++csrfCounter}` }),
    ...routes,
  };
  const fetchMock = vi.fn(async (input: Request | string | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const url = new URL(request.url);
    const text = request.method === "GET" ? "" : await request.clone().text();
    const call: RecordedCall = {
      method: request.method,
      path: url.pathname,
      headers: request.headers,
      body: text ? JSON.parse(text) : undefined,
    };
    calls.push(call);
    const handler = table[`${call.method} ${call.path}`];
    if (!handler) return problem(500, "INTERNAL", { unmatched: `${call.method} ${call.path}` });
    return handler instanceof Response ? handler.clone() : handler(call);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { calls, fetchMock, calledPaths: () => calls.map((c) => `${c.method} ${c.path}`) };
}

export const ME = {
  id: "11111111-1111-4111-8111-111111111111",
  login: "admin@example.org",
  fullName: "مدیر آزمایشی",
  roleId: "super_admin",
  permissions: ["staff.manage", "audit.read"],
  mustChangePassword: false,
  session: {
    id: "22222222-2222-4222-8222-222222222222",
    startedAt: "2026-11-30T08:00:00.000Z",
    absoluteExpiresAt: "2026-11-30T16:00:00.000Z",
    idleTimeoutSeconds: 900,
    reauthSecondsLeft: 0,
  },
};
