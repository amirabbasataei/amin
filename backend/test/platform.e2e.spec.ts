import {
  ADMIN_ORIGIN,
  ALLOWED_ORIGIN,
  csrfHeaders,
  createTestApp,
  newKey,
  testDatabaseUrl,
  TransactionalDb,
  type TestApp,
} from "./app.e2e";
import { resetTestSchema } from "./db";
import { testState } from "./test-routes";
import { listRoutes, routeViolations } from "../src/platform/openapi/routes";

interface ProblemBody {
  type: string;
  title: string;
  status: number;
  code: string;
  params: Record<string, unknown>;
  requestId: string;
}

const dbUrl = testDatabaseUrl();
const withDb = dbUrl ? describe : describe.skip;

describe("problem+json (no database needed)", () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp("public", { withTestRoutes: true });
  });
  afterAll(() => t.close());

  it("answers an unknown route with a problem document and the request id", async () => {
    const res = await t.inject({ method: "GET", url: "/nope" });
    expect(res.statusCode).toBe(404);
    expect(res.headers["content-type"]).toBe("application/problem+json; charset=utf-8");
    const body = res.json<ProblemBody>();
    expect(body).toEqual({
      type: "urn:amin:problem:not-found",
      title: "Not found",
      status: 404,
      code: "NOT_FOUND",
      params: {},
      requestId: expect.any(String),
    });
    expect(res.headers["x-request-id"]).toBe(body.requestId);
  });

  it("echoes a sane incoming x-request-id and replaces a hostile one", async () => {
    const good = await t.inject({
      method: "GET",
      url: "/nope",
      headers: { "x-request-id": "trace-abc_123.4" },
    });
    expect(good.headers["x-request-id"]).toBe("trace-abc_123.4");
    expect(good.json<ProblemBody>().requestId).toBe("trace-abc_123.4");

    const bad = await t.inject({
      method: "GET",
      url: "/nope",
      headers: { "x-request-id": "a b<script>" },
    });
    expect(bad.headers["x-request-id"]).not.toContain("<");
    expect(bad.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("sets the request id on successful responses too", async () => {
    const res = await t.inject({ method: "GET", url: "/csrf" });
    expect(res.statusCode).toBe(200);
    expect(res.headers["x-request-id"]).toBeDefined();
  });

  it("returns 500 INTERNAL without leaking the internal message", async () => {
    const res = await t.inject({ method: "GET", url: "/test/boom" });
    expect(res.statusCode).toBe(500);
    const body = res.json<ProblemBody>();
    expect(body.code).toBe("INTERNAL");
    expect(JSON.stringify(body)).not.toContain("hunter2");
    expect(JSON.stringify(body)).not.toContain("secret internal detail");
  });

  it("reports malformed JSON as a 400 problem", async () => {
    const res = await t.inject({
      method: "POST",
      url: "/test/webhook",
      headers: { "content-type": "application/json" },
      payload: "{not json",
    });
    expect(res.statusCode).toBe(400);
    expect(res.headers["content-type"]).toContain("application/problem+json");
    expect(res.json<ProblemBody>().code).toBe("BAD_REQUEST");
  });

  it("validates path params and coerces/limits query params with field paths", async () => {
    const badParam = await t.inject({ method: "GET", url: "/test/items/not-a-uuid" });
    expect(badParam.statusCode).toBe(400);
    const p = badParam.json<ProblemBody>();
    expect(p.code).toBe("VALIDATION");
    expect(p.params.issues).toEqual([expect.objectContaining({ path: "params.id" })]);

    const badQuery = await t.inject({ method: "GET", url: "/test/search?limit=500" });
    expect(badQuery.json<ProblemBody>().params.issues).toEqual([
      expect.objectContaining({ path: "query.limit" }),
    ]);

    const ok = await t.inject({ method: "GET", url: "/test/search?limit=7" });
    expect(ok.json()).toEqual({ limit: 7 });
    const dflt = await t.inject({ method: "GET", url: "/test/search" });
    expect(dflt.json()).toEqual({ limit: 10 });
  });

  it("serves the OpenAPI document outside production", async () => {
    const res = await t.inject({ method: "GET", url: "/openapi.json" });
    expect(res.statusCode).toBe(200);
    const doc = res.json<{ openapi: string; paths: Record<string, unknown> }>();
    expect(doc.openapi).toBe("3.1.0");
    expect(Object.keys(doc.paths)).toEqual(expect.arrayContaining(["/csrf", "/health"]));
  });
});

describe("CSRF (no database needed)", () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp("public", { withTestRoutes: true });
  });
  afterAll(() => t.close());

  it("rejects a mutation with no token", async () => {
    const res = await t.inject({
      method: "POST",
      url: "/test/echo",
      headers: { origin: ALLOWED_ORIGIN, "idempotency-key": newKey() },
      payload: { amount: "1" },
    });
    expect(res.statusCode).toBe(403);
    const body = res.json<ProblemBody>();
    expect(body.code).toBe("CSRF_INVALID");
    expect(body.params.reason).toBe("token_missing");
  });

  it("rejects a foreign Origin even with a valid token", async () => {
    const h = await csrfHeaders(t);
    const res = await t.inject({
      method: "POST",
      url: "/test/echo",
      headers: { ...h, origin: "https://evil.example", "idempotency-key": newKey() },
      payload: { amount: "1" },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json<ProblemBody>().params.reason).toBe("origin");
  });

  it("rejects a cross-site request that carries no Origin", async () => {
    const h = await csrfHeaders(t);
    const res = await t.inject({
      method: "POST",
      url: "/test/echo",
      headers: {
        cookie: h.cookie as string,
        "x-csrf-token": h["x-csrf-token"] as string,
        "sec-fetch-site": "cross-site",
        "idempotency-key": newKey(),
      },
      payload: { amount: "1" },
    });
    expect(res.statusCode).toBe(403);
  });

  it("rejects a tampered token and a token from another cookie", async () => {
    const a = await csrfHeaders(t);
    const b = await csrfHeaders(t);
    for (const token of [`${a["x-csrf-token"]}x`, b["x-csrf-token"] as string]) {
      const res = await t.inject({
        method: "POST",
        url: "/test/echo",
        headers: { ...a, "x-csrf-token": token, "idempotency-key": newKey() },
        payload: { amount: "1" },
      });
      expect(res.statusCode).toBe(403);
      expect(res.json<ProblemBody>().params.reason).toBe("token_mismatch");
    }
  });

  it("issues an HttpOnly SameSite=Strict cookie and a stable token for the same cookie", async () => {
    const first = await t.inject({ method: "GET", url: "/csrf" });
    const raw = String(first.headers["set-cookie"]);
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/SameSite=Strict/i);
    expect(first.headers["cache-control"]).toBe("no-store");

    const cookie = first.cookies[0];
    const second = await t.inject({
      method: "GET",
      url: "/csrf",
      cookies: { [cookie?.name ?? ""]: cookie?.value ?? "" },
    });
    expect(second.json<{ csrfToken: string }>().csrfToken).toBe(
      first.json<{ csrfToken: string }>().csrfToken,
    );
    expect(second.headers["set-cookie"]).toBeUndefined();
  });

  it("does not accept the admin listener's token on the public listener", async () => {
    const admin = await createTestApp("admin");
    try {
      const adminHeaders = await csrfHeaders(admin, "admin");
      const res = await t.inject({
        method: "POST",
        url: "/test/echo",
        headers: { ...adminHeaders, origin: ALLOWED_ORIGIN, "idempotency-key": newKey() },
        payload: { amount: "1" },
      });
      expect(res.statusCode).toBe(403);
    } finally {
      await admin.close();
    }
  });

  it("lets a @SkipCsrf route through and never checks safe methods", async () => {
    const res = await t.inject({ method: "POST", url: "/test/webhook" });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ received: true });
  });
});

describe("listeners (no database needed)", () => {
  let pub: TestApp;
  let admin: TestApp;
  beforeAll(async () => {
    pub = await createTestApp("public");
    admin = await createTestApp("admin");
  });
  afterAll(async () => {
    await pub.close();
    await admin.close();
  });

  it("does not serve admin routes on the public listener", async () => {
    for (const url of ["/admin/health", "/admin/csrf", "/admin/openapi.json"]) {
      const res = await pub.inject({ method: "GET", url });
      expect(res.statusCode).toBe(404);
      expect(res.json<ProblemBody>().code).toBe("NOT_FOUND");
    }
  });

  it("does not serve customer routes on the admin listener", async () => {
    for (const url of ["/health", "/csrf", "/openapi.json"]) {
      const res = await admin.inject({ method: "GET", url });
      expect(res.statusCode).toBe(404);
    }
    const post = await admin.inject({ method: "POST", url: "/auth/otp/request" });
    expect(post.statusCode).toBe(404);
  });

  it("serves the admin CSRF endpoint and document on the admin listener", async () => {
    expect((await admin.inject({ method: "GET", url: "/admin/csrf" })).statusCode).toBe(200);
    const doc = (await admin.inject({ method: "GET", url: "/admin/openapi.json" })).json<{
      paths: Record<string, unknown>;
    }>();
    // The staff routes (Phase 7) are in the admin document, and none of them in the public one below.
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining(["/admin/csrf", "/admin/health", "/admin/me", "/admin/auth/login"]),
    );
    const pubDoc = (await pub.inject({ method: "GET", url: "/openapi.json" })).json<{
      paths: Record<string, unknown>;
    }>();
    expect(Object.keys(pubDoc.paths).some((p) => p.startsWith("/admin"))).toBe(false);
  });

  it("gives the admin listener its own CORS origin", async () => {
    const res = await admin.inject({
      method: "OPTIONS",
      url: "/admin/health",
      headers: { origin: ADMIN_ORIGIN, "access-control-request-method": "GET" },
    });
    expect(res.headers["access-control-allow-origin"]).toBe(ADMIN_ORIGIN);
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("lets a browser preflight DELETE and PUT (the CORS default is GET, HEAD and POST only)", async () => {
    for (const [t, origin] of [
      [pub, ALLOWED_ORIGIN],
      [admin, ADMIN_ORIGIN],
    ] as const) {
      const res = await t.inject({
        method: "OPTIONS",
        url: "/me/passkeys/x",
        headers: { origin, "access-control-request-method": "DELETE" },
      });
      expect(res.headers["access-control-allow-origin"]).toBe(origin);
      expect(String(res.headers["access-control-allow-methods"])).toMatch(/DELETE/);
      expect(String(res.headers["access-control-allow-methods"])).toMatch(/PUT/);
      expect(String(res.headers["access-control-allow-methods"])).toMatch(/PATCH/);
    }
  });

  it("documents and protects every route (mutation/idempotency/CSRF rules)", () => {
    expect(routeViolations(listRoutes(pub.app))).toEqual([]);
    expect(routeViolations(listRoutes(admin.app))).toEqual([]);
  });

  it("requires an Idempotency-Key on a mutation", async () => {
    const h = { ...(await csrfHeaders(pub)) };
    const noKey = await pub.inject({
      method: "POST",
      url: "/auth/otp/request",
      headers: h,
      payload: { phone: "09121234567" },
    });
    expect(noKey.statusCode).toBe(400);
    expect(noKey.json<ProblemBody>().code).toBe("IDEMPOTENCY_KEY_REQUIRED");
  });
});

describe("rate limiting (no database needed)", () => {
  it("answers 429 with problem+json and Retry-After once the limit is spent", async () => {
    const t = await createTestApp("public");
    try {
      let last: Awaited<ReturnType<TestApp["inject"]>> | undefined;
      for (let i = 0; i < 301; i++) last = await t.inject({ method: "GET", url: "/csrf" });
      expect(last?.statusCode).toBe(429);
      expect(last?.headers["content-type"]).toContain("application/problem+json");
      expect(Number(last?.headers["retry-after"])).toBeGreaterThan(0);
      const body = last?.json<ProblemBody>();
      expect(body?.code).toBe("RATE_LIMITED");
      expect(body?.params.retryAfterSeconds).toEqual(expect.any(Number));
    } finally {
      await t.close();
    }
  });
});

withDb("HTTP idempotency (postgres)", () => {
  let db: TransactionalDb;
  let t: TestApp;

  beforeAll(async () => {
    await resetTestSchema(dbUrl as string);
  });
  beforeEach(async () => {
    db = new TransactionalDb(dbUrl as string);
    await db.begin();
    testState.executions = 0;
    testState.failuresLeft = 0;
    testState.gate = undefined;
    t = await createTestApp("public", { withTestRoutes: true, db });
  });
  afterEach(async () => {
    await t.close();
    await db.rollback();
  });

  const call = async (
    path: string,
    key: string | undefined,
    payload: unknown = { amount: "5" },
  ) => {
    const h = await csrfHeaders(t);
    return t.inject({
      method: "POST",
      url: path,
      headers: key === undefined ? h : { ...h, "idempotency-key": key },
      payload: payload as object,
    });
  };

  it("requires an Idempotency-Key on a mutation", async () => {
    const res = await call("/test/echo", undefined);
    expect(res.statusCode).toBe(400);
    expect(res.json<ProblemBody>().code).toBe("IDEMPOTENCY_KEY_REQUIRED");
    expect(testState.executions).toBe(0);
  });

  it("rejects a key that is not a UUID v4", async () => {
    const res = await call("/test/echo", "not-a-uuid");
    expect(res.statusCode).toBe(400);
    const body = res.json<ProblemBody>();
    expect(body.code).toBe("VALIDATION");
    expect(body.params.issues).toEqual([
      expect.objectContaining({ path: "header.idempotency-key" }),
    ]);
  });

  it("replays the stored response for the same key and body, running the handler once", async () => {
    const key = newKey();
    const first = await call("/test/echo", key);
    expect(first.statusCode).toBe(201);
    expect(first.headers["idempotent-replayed"]).toBeUndefined();
    expect(first.json()).toEqual({ amount: "5", executions: 1 });

    const again = await call("/test/echo", key);
    expect(again.statusCode).toBe(201);
    expect(again.headers["idempotent-replayed"]).toBe("true");
    expect(again.json()).toEqual(first.json());
    expect(testState.executions).toBe(1);
  });

  it("treats the same body with reordered keys as the same request", async () => {
    const key = newKey();
    await call("/test/echo", key, { amount: "5", note: "x" });
    const again = await call("/test/echo", key, { note: "x", amount: "5" });
    expect(again.headers["idempotent-replayed"]).toBe("true");
    expect(testState.executions).toBe(1);
  });

  it("answers 409 IDEMPOTENCY_KEY_REUSED when the key comes back with a different body or route", async () => {
    const key = newKey();
    await call("/test/echo", key, { amount: "5" });

    const otherBody = await call("/test/echo", key, { amount: "6" });
    expect(otherBody.statusCode).toBe(409);
    expect(otherBody.json<ProblemBody>().code).toBe("IDEMPOTENCY_KEY_REUSED");

    const otherRoute = await call("/test/flaky", key, {});
    expect(otherRoute.statusCode).toBe(409);
    expect(otherRoute.json<ProblemBody>().code).toBe("IDEMPOTENCY_KEY_REUSED");
    expect(testState.executions).toBe(1);
  });

  it("does not consume the key when validation fails", async () => {
    const key = newKey();
    const bad = await call("/test/echo", key, { amount: "-1" });
    expect(bad.statusCode).toBe(400);
    const good = await call("/test/echo", key, { amount: "1" });
    expect(good.statusCode).toBe(201);
    expect(good.headers["idempotent-replayed"]).toBeUndefined();
  });

  it("releases the key when the handler fails, so a retry runs again", async () => {
    const key = newKey();
    testState.failuresLeft = 1;
    const failed = await call("/test/flaky", key, {});
    expect(failed.statusCode).toBe(503);
    expect(failed.json<ProblemBody>().code).toBe("PRODUCT_UNAVAILABLE");

    const retry = await call("/test/flaky", key, {});
    expect(retry.statusCode).toBe(201);
    expect(retry.headers["idempotent-replayed"]).toBeUndefined();
    expect(testState.executions).toBe(2);
  });

  it("maps ledger and domain errors to problem+json", async () => {
    const insufficient = await call("/test/insufficient", newKey(), {});
    expect(insufficient.statusCode).toBe(409);
    expect(insufficient.json<ProblemBody>()).toMatchObject({
      code: "INSUFFICIENT_FUNDS",
      status: 409,
      params: {},
    });

    const locked = await call("/test/locked", newKey(), {});
    expect(locked.statusCode).toBe(403);
    expect(locked.json<ProblemBody>()).toMatchObject({
      code: "POCKET_LOCKED",
      params: { until: "2027-01-01T00:00:00.000Z" },
    });
  });

  it("answers 409 IDEMPOTENCY_IN_PROGRESS while the first request is still running", async () => {
    const key = newKey();
    let release: () => void = () => undefined;
    testState.gate = new Promise<void>((resolve) => (release = resolve));

    const first = call("/test/slow", key, {});
    // Wait until the first request has claimed the key and reached the handler.
    for (let i = 0; i < 100 && testState.executions === 0; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(testState.executions).toBe(1);

    const second = await call("/test/slow", key, {});
    expect(second.statusCode).toBe(409);
    expect(second.json<ProblemBody>().code).toBe("IDEMPOTENCY_IN_PROGRESS");
    expect(second.headers["retry-after"]).toBe("1");

    release();
    expect((await first).statusCode).toBe(200);
    const replay = await call("/test/slow", key, {});
    expect(replay.headers["idempotent-replayed"]).toBe("true");
    expect(testState.executions).toBe(1);
  });

  it("forgets a stored response after 24 hours (fake clock)", async () => {
    const key = newKey();
    await call("/test/echo", key);
    t.clock.advance(23 * 3_600_000);
    expect((await call("/test/echo", key)).headers["idempotent-replayed"]).toBe("true");
    t.clock.advance(2 * 3_600_000);
    const later = await call("/test/echo", key);
    expect(later.headers["idempotent-replayed"]).toBeUndefined();
    expect(testState.executions).toBe(2);
  });

  it("takes over a key whose first request died (stale in_progress)", async () => {
    const key = newKey();
    await db.query(
      `INSERT INTO http_idempotency (scope, key, request_hash, state, created_at, expires_at)
       VALUES ('anon', $1, 'dead', 'in_progress', $2, $3)`,
      [key, t.clock.now(), new Date(t.clock.now().getTime() + 86_400_000)],
    );
    t.clock.advance(61_000);
    const res = await call("/test/echo", key);
    expect(res.statusCode).toBe(201);
    expect(testState.executions).toBe(1);
  });

  it("keeps the same key separate per scope", async () => {
    const key = newKey();
    await call("/test/echo", key);
    await db.query("UPDATE http_idempotency SET scope = 'user-1' WHERE key = $1", [key]);
    const other = await call("/test/echo", key);
    expect(other.headers["idempotent-replayed"]).toBeUndefined();
    expect(testState.executions).toBe(2);
  });
});
