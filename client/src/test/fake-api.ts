import { vi } from "vitest";

/**
 * A fetch-level stand-in for the public API, used by tests only (failure states are simulated in test files,
 * never in shipped code). Routes are keyed `"METHOD /path"`; `GET /csrf` is answered unless a test overrides
 * it. An unmatched request answers 500 naming itself, so a missing route fails loudly. The real client, CSRF
 * handling and error mapping run on top of it.
 */
export interface RecordedCall {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Headers;
  credentials: RequestCredentials;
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
    "GET /csrf": () => json({ csrfToken: `csrf-${++csrfCounter}` }),
    ...routes,
  };
  const fetchMock = vi.fn(async (input: Request | string | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const url = new URL(request.url);
    const text = request.method === "GET" ? "" : await request.clone().text();
    const call: RecordedCall = {
      method: request.method,
      path: url.pathname,
      query: url.searchParams,
      headers: request.headers,
      credentials: request.credentials,
      body: text ? JSON.parse(text) : undefined,
    };
    calls.push(call);
    const handler = table[`${call.method} ${call.path}`];
    if (!handler) return problem(500, "INTERNAL", { unmatched: `${call.method} ${call.path}` });
    return handler instanceof Response ? handler.clone() : handler(call);
  });
  vi.stubGlobal("fetch", fetchMock);
  return {
    calls,
    fetchMock,
    set(route: string, handler: Handler | Response) {
      table[route] = handler;
    },
    of: (route: string) => calls.filter((c) => `${c.method} ${c.path}` === route),
  };
}
