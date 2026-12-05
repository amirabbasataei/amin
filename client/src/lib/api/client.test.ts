import { afterEach, describe, expect, it, vi } from "vitest";
import { installFakeApi, json, noContent, problem } from "@/test/fake-api";
import { createPublicApi, CSRF_PLACEHOLDER, intentHeaders } from "./client";
import { ApiError } from "./problem";

// Obviously made up, so it reads as test data to people and to the secret scanner alike.
const INTENT = "00000000-0000-4000-8000-000000000001";
const make = (timeoutMs?: number) =>
  createPublicApi({ baseUrl: "http://localhost:4000", ...(timeoutMs ? { timeoutMs } : {}) });

afterEach(() => vi.unstubAllGlobals());

const createPocket = (api: ReturnType<typeof make>) =>
  api.call(
    api.client.POST("/pockets", {
      params: { header: intentHeaders(INTENT) },
      body: { name: "سفر" },
    }),
  );

describe("public API client", () => {
  it("sends cookies, and a read carries no CSRF token", async () => {
    const fake = installFakeApi({ "GET /pockets": json({ pockets: [] }) });
    const api = make();
    await expect(api.call(api.client.GET("/pockets"))).resolves.toEqual({ pockets: [] });
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]?.credentials).toBe("include");
    expect(fake.calls[0]?.headers.get("x-csrf-token")).toBeNull();
  });

  it("fetches one CSRF token for mutations and sends the intent's idempotency key", async () => {
    const fake = installFakeApi({ "POST /pockets": () => json({}, 201) });
    const api = make();
    await createPocket(api);
    await createPocket(api);
    expect(fake.of("GET /csrf")).toHaveLength(1);
    const [first, second] = fake.of("POST /pockets");
    expect(first?.headers.get("x-csrf-token")).toBe("csrf-1");
    expect(second?.headers.get("x-csrf-token")).toBe("csrf-1");
    expect(first?.headers.get("idempotency-key")).toBe(INTENT);
  });

  it("uses the token a sign-in returned", async () => {
    const fake = installFakeApi({ "POST /auth/logout": noContent() });
    const api = make();
    api.setCsrfToken("from-sign-in");
    await api.call(api.client.POST("/auth/logout", { params: { header: CSRF_PLACEHOLDER } }));
    expect(fake.of("GET /csrf")).toHaveLength(0);
    expect(fake.of("POST /auth/logout")[0]?.headers.get("x-csrf-token")).toBe("from-sign-in");
  });

  it("reports a lost session once, and asks for a new token next time", async () => {
    const fake = installFakeApi({ "POST /pockets": problem(401, "UNAUTHENTICATED") });
    const api = make();
    const lost = vi.fn();
    api.setSessionLostHandler(lost);
    await expect(createPocket(api)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    expect(lost).toHaveBeenCalledTimes(1);
    await expect(createPocket(api)).rejects.toBeInstanceOf(ApiError);
    expect(fake.of("GET /csrf")).toHaveLength(2);
  });

  it("leaves a step-up request to the caller: it is not a lost session", async () => {
    installFakeApi({
      "POST /pockets": problem(401, "STEP_UP_REQUIRED", {
        purpose: "pocket_lock",
        methods: ["otp"],
      }),
    });
    const api = make();
    const lost = vi.fn();
    api.setSessionLostHandler(lost);
    await expect(createPocket(api)).rejects.toMatchObject({
      status: 401,
      code: "STEP_UP_REQUIRED",
      params: { purpose: "pocket_lock" },
      requestId: "req-test",
    });
    expect(lost).not.toHaveBeenCalled();
  });

  it("never retries a failed POST by itself", async () => {
    const fake = installFakeApi({
      "POST /pockets": () => {
        throw new TypeError("offline");
      },
    });
    await expect(createPocket(make())).rejects.toMatchObject({ code: "NETWORK", status: 0 });
    expect(fake.of("POST /pockets")).toHaveLength(1);
  });

  it("gives up after the timeout", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (request: Request) =>
          new Promise<Response>((_, reject) => {
            request.signal.addEventListener("abort", () => reject(new Error("aborted")));
          }),
      ),
    );
    const api = make(20);
    await expect(api.call(api.client.GET("/me"))).rejects.toMatchObject({ code: "TIMEOUT" });
  });

  it("turns an unreadable failure into UNKNOWN with the request id", async () => {
    installFakeApi({
      "GET /me": new Response("<html>bad gateway</html>", {
        status: 502,
        headers: { "x-request-id": "req-9" },
      }),
    });
    const api = make();
    await expect(api.call(api.client.GET("/me"))).rejects.toMatchObject({
      status: 502,
      code: "UNKNOWN",
      requestId: "req-9",
    });
  });
});
