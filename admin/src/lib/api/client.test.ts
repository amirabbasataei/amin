// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAdminApi, CSRF_PLACEHOLDER } from "./client";
import { ApiError } from "./problem";
import { installFakeApi, json, noContent, problem } from "@/test/fake-api";

afterEach(() => vi.unstubAllGlobals());

const make = () => createAdminApi({ baseUrl: "http://localhost:4001" });

describe("admin API client", () => {
  it("sends cookies and no CSRF header on a GET", async () => {
    const fake = installFakeApi({ "GET /admin/me": json({ id: "x" }) });
    const api = make();
    await api.call(api.client.GET("/admin/me"));
    const [call] = fake.calls;
    expect(call?.path).toBe("/admin/me");
    expect(call?.headers.get("x-csrf-token")).toBeNull();
    const request = fake.fetchMock.mock.calls[0]?.[0] as Request;
    expect(request.credentials).toBe("include");
  });

  it("fetches a CSRF token before the first mutation and reuses it", async () => {
    const fake = installFakeApi({
      "POST /admin/auth/logout": noContent(),
    });
    const api = make();
    await api.call(api.client.POST("/admin/auth/logout", { params: { header: CSRF_PLACEHOLDER } }));
    await api.call(api.client.POST("/admin/auth/logout", { params: { header: CSRF_PLACEHOLDER } }));
    expect(fake.calledPaths()).toEqual([
      "GET /admin/csrf",
      "POST /admin/auth/logout",
      "POST /admin/auth/logout",
    ]);
    const posts = fake.calls.filter((c) => c.method === "POST");
    expect(posts.map((c) => c.headers.get("x-csrf-token"))).toEqual(["csrf-1", "csrf-1"]);
  });

  it("asks for only one token when several mutations start together", async () => {
    const fake = installFakeApi({ "POST /admin/auth/logout": noContent() });
    const api = make();
    const post = () =>
      api.call(api.client.POST("/admin/auth/logout", { params: { header: CSRF_PLACEHOLDER } }));
    await Promise.all([post(), post(), post()]);
    expect(fake.calls.filter((c) => c.path === "/admin/csrf")).toHaveLength(1);
  });

  it("uses the token a sign-in call returned instead of fetching one", async () => {
    const fake = installFakeApi({ "POST /admin/auth/logout": noContent() });
    const api = make();
    api.setCsrfToken("from-login");
    await api.call(api.client.POST("/admin/auth/logout", { params: { header: CSRF_PLACEHOLDER } }));
    expect(fake.calledPaths()).toEqual(["POST /admin/auth/logout"]);
    expect(fake.calls[0]?.headers.get("x-csrf-token")).toBe("from-login");
  });

  it("drops the token after a 401 and fetches a fresh one next time", async () => {
    let n = 0;
    const fake = installFakeApi({
      "GET /admin/me": () => (n++ === 0 ? problem(401, "UNAUTHENTICATED") : json({ id: "x" })),
      "POST /admin/auth/logout": noContent(),
    });
    const api = make();
    api.setCsrfToken("old");
    await expect(api.call(api.client.GET("/admin/me"))).rejects.toBeInstanceOf(ApiError);
    await api.call(api.client.POST("/admin/auth/logout", { params: { header: CSRF_PLACEHOLDER } }));
    expect(fake.calls.at(-1)?.headers.get("x-csrf-token")).toBe("csrf-1");
  });

  it("turns problem+json into an ApiError with code, params and request id", async () => {
    installFakeApi({
      "POST /admin/auth/login": problem(429, "STAFF_LOCKED", { retryAfterSeconds: 600 }),
    });
    const api = make();
    const error = await api
      .call(
        api.client.POST("/admin/auth/login", {
          params: { header: CSRF_PLACEHOLDER },
          body: { login: "a@b.c", password: "x" },
        }),
      )
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 429,
      code: "STAFF_LOCKED",
      params: { retryAfterSeconds: 600 },
      requestId: "req-test",
    });
    // the message is the code only: nothing from the body can reach a log through it
    expect((error as ApiError).message).toBe("STAFF_LOCKED");
  });

  it("maps an unreadable error body to UNKNOWN", async () => {
    installFakeApi({
      "GET /admin/me": new Response("<html>Bad gateway</html>", {
        status: 502,
        headers: { "content-type": "text/html", "x-request-id": "proxy-1" },
      }),
    });
    const api = make();
    const error = await api.call(api.client.GET("/admin/me")).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 502, code: "UNKNOWN", requestId: "proxy-1" });
  });

  it("returns undefined for a 204", async () => {
    installFakeApi({ "POST /admin/auth/logout": noContent() });
    const api = make();
    await expect(
      api.call(api.client.POST("/admin/auth/logout", { params: { header: CSRF_PLACEHOLDER } })),
    ).resolves.toBeUndefined();
  });

  describe("lost sessions", () => {
    it.each(["UNAUTHENTICATED", "TOTP_REQUIRED"])("calls the handler for 401 %s", async (code) => {
      installFakeApi({ "GET /admin/me": problem(401, code) });
      const api = make();
      const handler = vi.fn();
      api.setSessionLostHandler(handler);
      await api.call(api.client.GET("/admin/me")).catch(() => undefined);
      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0]?.[0]).toMatchObject({ code });
    });

    it.each([
      [401, "INVALID_CREDENTIALS"],
      [401, "TOTP_INVALID"],
      [403, "FORBIDDEN"],
      [403, "REAUTH_REQUIRED"],
    ])("leaves %s %s to the form", async (status, code) => {
      installFakeApi({ "GET /admin/me": problem(status, code) });
      const api = make();
      const handler = vi.fn();
      api.setSessionLostHandler(handler);
      await api.call(api.client.GET("/admin/me")).catch(() => undefined);
      expect(handler).not.toHaveBeenCalled();
    });
  });

  it("does not retry a failed POST", async () => {
    const fake = installFakeApi({ "POST /admin/staff": problem(500, "INTERNAL") });
    const api = make();
    await api
      .call(
        api.client.POST("/admin/staff", {
          params: { header: CSRF_PLACEHOLDER },
          body: { login: "a@b.c", fullName: "n", roleId: "support", initialPassword: "x" },
        }),
      )
      .catch(() => undefined);
    expect(fake.calls.filter((c) => c.path === "/admin/staff")).toHaveLength(1);
  });

  it("reports a network failure as NETWORK", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    const api = make();
    await expect(api.call(api.client.GET("/admin/me"))).rejects.toMatchObject({
      code: "NETWORK",
      status: 0,
    });
  });

  it("reports a slow answer as TIMEOUT", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (request: Request) =>
          new Promise<Response>((_, reject) => {
            request.signal.addEventListener("abort", () => reject(request.signal.reason));
          }),
      ),
    );
    const api = createAdminApi({ baseUrl: "http://localhost:4001", timeoutMs: 20 });
    await expect(api.call(api.client.GET("/admin/me"))).rejects.toMatchObject({ code: "TIMEOUT" });
  });
});
