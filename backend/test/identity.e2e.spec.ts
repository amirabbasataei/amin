import {
  ALLOWED_ORIGIN,
  cookieOf,
  createTestApp,
  csrfHeaders,
  newKey,
  signIn,
  testDatabaseUrl,
  TransactionalDb,
  type SignedIn,
  type TestApp,
} from "./app.e2e";
import { resetTestSchema } from "./db";
import { listRoutes } from "../src/platform/openapi/routes";

interface ProblemBody {
  code: string;
  params: Record<string, unknown>;
  status: number;
}

const dbUrl = testDatabaseUrl();
const withDb = dbUrl ? describe : describe.skip;

const PHONE = "09121234567";
const E164 = "+989121234567";
const DAY = 24 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;

describe("identity routes (no database needed)", () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp("public");
  });
  afterAll(() => t.close());

  it("exposes exactly these routes without a session (everything else is denied by default)", () => {
    const open = listRoutes(t.app)
      .filter((r) => r.publicReason)
      .map((r) => `${r.method} ${r.path}`);
    expect(open).toEqual([
      "POST /auth/legacy-link",
      "POST /auth/logout",
      "POST /auth/otp/request",
      "POST /auth/otp/verify",
      "POST /auth/passkey/login/options",
      "POST /auth/passkey/login/verify",
      "GET /csrf",
      "GET /health",
      "GET /psp/callback",
      "POST /webhooks/kyc",
    ]);
    const closed = listRoutes(t.app)
      .filter((r) => !r.publicReason)
      .map((r) => `${r.method} ${r.path}`);
    expect(closed).toEqual([
      "GET /assets",
      "POST /auth/step-up/otp",
      "POST /auth/step-up/otp/request",
      "POST /auth/step-up/passkey",
      "POST /auth/step-up/passkey/options",
      "GET /bank-accounts",
      "POST /bank-accounts",
      "DELETE /bank-accounts/{id}",
      "GET /kyc",
      "POST /kyc/{level}/start",
      "POST /kyc/identity",
      "GET /me",
      "GET /me/limits",
      "GET /me/passkeys",
      "POST /me/passkeys",
      "DELETE /me/passkeys/{id}",
      "POST /me/passkeys/options",
      "GET /me/sessions",
      "DELETE /me/sessions/{id}",
      "GET /pockets",
      "POST /pockets",
      "PATCH /pockets/{id}",
      "POST /pockets/{id}/lock",
      "POST /topups",
      "GET /topups/{id}",
      "GET /transactions",
      "GET /transactions/{ref}",
      "GET /wallet",
    ]);
  });

  it("answers 401 to a protected route without a session, and with a made-up one", async () => {
    const none = await t.inject({ method: "GET", url: "/me" });
    expect(none.statusCode).toBe(401);
    expect(none.json<ProblemBody>().code).toBe("UNAUTHENTICATED");
    expect(none.headers["cache-control"]).toBe("no-store");

    const fake = await t.inject({
      method: "GET",
      url: "/me",
      headers: { cookie: `kif_sid=${"a".repeat(43)}` },
    });
    expect(fake.statusCode).toBe(401);
    // The dead cookie is cleared so the browser stops sending it.
    expect(fake.cookies.find((c) => c.name === "kif_sid")?.value).toBe("");
  });

  it("documents the session cookie on protected routes only", async () => {
    const doc = (await t.inject({ method: "GET", url: "/openapi.json" })).json<{
      paths: Record<string, Record<string, { security?: unknown; responses: object }>>;
      components: { securitySchemes?: Record<string, unknown> };
    }>();
    expect(doc.components.securitySchemes).toHaveProperty("sessionCookie");
    expect(doc.paths["/me"]?.get?.security).toEqual([{ sessionCookie: [] }]);
    expect(doc.paths["/me"]?.get?.responses).toHaveProperty("401");
    expect(doc.paths["/auth/otp/request"]?.post?.security).toBeUndefined();
    expect(doc.paths["/health"]?.get?.security).toBeUndefined();
  });

  it("validates the phone number and the code format with field paths", async () => {
    const h = { ...(await csrfHeaders(t)), "idempotency-key": newKey() };
    const bad = await t.inject({
      method: "POST",
      url: "/auth/otp/request",
      headers: h,
      payload: { phone: "02112345678" },
    });
    expect(bad.statusCode).toBe(400);
    const body = bad.json<ProblemBody>();
    expect(body.code).toBe("VALIDATION");
    expect(body.params.issues).toEqual([expect.objectContaining({ path: "body.phone" })]);
    expect(t.sms.sent).toEqual([]);

    const badCode = await t.inject({
      method: "POST",
      url: "/auth/otp/verify",
      headers: await csrfHeaders(t),
      payload: { phone: PHONE, code: "12ab" },
    });
    expect(badCode.json<ProblemBody>().params.issues).toEqual([
      expect.objectContaining({ path: "body.code" }),
    ]);
  });
});

withDb("customer sign-in (postgres)", () => {
  let db: TransactionalDb;
  let t: TestApp;

  beforeAll(async () => {
    await resetTestSchema(dbUrl as string);
  });
  beforeEach(async () => {
    db = new TransactionalDb(dbUrl as string);
    await db.begin();
    t = await createTestApp("public", { withTestRoutes: true, db });
  });
  afterEach(async () => {
    await t.close();
    await db.rollback();
  });

  const request = async (phone = PHONE, anon?: Record<string, string>) =>
    t.inject({
      method: "POST",
      url: "/auth/otp/request",
      headers: { ...(anon ?? (await csrfHeaders(t))), "idempotency-key": newKey() },
      payload: { phone },
    });

  const verify = (anon: Record<string, string>, code: string, phone = PHONE) =>
    t.inject({ method: "POST", url: "/auth/otp/verify", headers: anon, payload: { phone, code } });

  it("signs in on the happy path: code by SMS, user created, cookie set, /me works", async () => {
    const anon = await csrfHeaders(t);
    const asked = await request(PHONE, anon);
    expect(asked.statusCode).toBe(202);
    expect(asked.json()).toEqual({ expiresInSeconds: 120, resendAfterSeconds: 60 });
    expect(t.sms.sent).toHaveLength(1);
    expect(t.sms.sent[0]?.phoneE164).toBe(E164);
    const code = t.sms.lastCode(E164) as string;
    expect(code).toMatch(/^\d{6}$/);

    const res = await verify(anon, code);
    expect(res.statusCode).toBe(200);
    const body = res.json<{ user: { id: string; phone: string }; csrfToken: string }>();
    expect(body.user.phone).toBe(E164);
    expect(body.csrfToken).not.toBe(anon["x-csrf-token"]);
    expect(res.headers["cache-control"]).toBe("no-store");

    const cookie = res.cookies.find((c) => c.name === "kif_sid");
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Strict", path: "/" });
    expect(cookie?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(cookie?.domain).toBeUndefined();
    expect(cookie?.maxAge).toBe(30 * 24 * 60 * 60);

    // The user, their owner row and the audit entries exist.
    const rows = await db.query<{ owner: string; created: string; login: string }>(
      `SELECT (SELECT count(*) FROM owners o WHERE o.kind = 'user' AND o.ref_id = u.id)::text AS owner,
              (SELECT count(*) FROM audit_log WHERE action = 'user.created')::text AS created,
              (SELECT count(*) FROM audit_log WHERE action = 'auth.login')::text AS login
         FROM users u WHERE u.phone_e164 = $1`,
      [E164],
    );
    expect(rows.rows).toEqual([{ owner: "1", created: "1", login: "1" }]);

    const me = await t.inject({
      method: "GET",
      url: "/me",
      headers: { cookie: `kif_sid=${cookie?.value ?? ""}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toEqual({
      id: body.user.id,
      phone: E164,
      fullName: null,
      kycLevel: 0,
    });
  });

  it("stubs the legacy link with 501 until Phase 28", async () => {
    const res = await t.inject({
      method: "POST",
      url: "/auth/legacy-link",
      headers: { ...(await csrfHeaders(t)), "idempotency-key": newKey() },
      payload: { phone: PHONE },
    });
    expect(res.statusCode).toBe(501);
    expect(res.json<ProblemBody>().code).toBe("NOT_IMPLEMENTED");
  });

  it("uses `__Host-` and Secure for the session cookie in production", async () => {
    const prod = await createTestApp("public", {
      db,
      env: {
        NODE_ENV: "production",
        KYC_PROVIDER: "none",
        PSP_PROVIDER: "zarinpal",
        ZARINPAL_MERCHANT_ID: "00000000-0000-4000-8000-000000000000",
        PSP_CALLBACK_BASE_URL: "https://api.example.ir",
        SMS_PROVIDER: "kavenegar",
        KAVENEGAR_API_KEY: "unused",
        KAVENEGAR_OTP_TEMPLATE: "unused",
      },
    });
    try {
      const anon = await csrfHeaders(prod);
      await prod.inject({
        method: "POST",
        url: "/auth/otp/request",
        headers: { ...anon, "idempotency-key": newKey() },
        payload: { phone: PHONE },
      });
      const res = await prod.inject({
        method: "POST",
        url: "/auth/otp/verify",
        headers: anon,
        payload: { phone: PHONE, code: prod.sms.lastCode(E164) },
      });
      expect(res.statusCode).toBe(200);
      expect(res.cookies.find((c) => c.name === "__Host-kif_sid")).toMatchObject({
        httpOnly: true,
        secure: true,
        sameSite: "Strict",
        path: "/",
      });
      expect(anon.cookie).toMatch(/^__Host-kif_csrf=/);
    } finally {
      await prod.close();
    }
  });

  it("normalises Persian digits and the +98 / 0098 / 98 spellings", async () => {
    await request("۰۹۱۲۱۲۳۴۵۶۷");
    expect(t.sms.sent.at(-1)?.phoneE164).toBe(E164);
    t.clock.advance(2 * MINUTE);
    await request("+98 912 123 4567");
    t.clock.advance(2 * MINUTE);
    await request("00989121234567");
    expect(t.sms.sent.map((m) => m.phoneE164)).toEqual([E164, E164, E164]);

    const anon = await csrfHeaders(t);
    const res = await verify(anon, t.sms.lastCode(E164) as string);
    expect(res.statusCode).toBe(200);
  });

  it("accepts a code typed with Persian digits", async () => {
    const anon = await csrfHeaders(t);
    await request(PHONE, anon);
    const code = t.sms.lastCode(E164) as string;
    const persian = code.replace(/\d/g, (d) => String.fromCharCode(0x06f0 + Number(d)));
    expect((await verify(anon, persian)).statusCode).toBe(200);
  });

  it("gives the same answer for a known and an unknown number", async () => {
    const first = await signIn(t, PHONE); // creates the account
    expect(first.user.phone).toBe(E164);
    t.clock.advance(2 * MINUTE);
    const known = await request(PHONE);
    const unknown = await request("09351112233");
    expect(known.statusCode).toBe(unknown.statusCode);
    expect(known.json()).toEqual(unknown.json());
    expect(known.headers["content-type"]).toBe(unknown.headers["content-type"]);
  });

  it("rejects a wrong code, counts down, and still accepts the right one", async () => {
    const anon = await csrfHeaders(t);
    await request(PHONE, anon);
    const code = t.sms.lastCode(E164) as string;
    const wrong = code === "000000" ? "111111" : "000000";

    const first = await verify(anon, wrong);
    expect(first.statusCode).toBe(400);
    expect(first.json<ProblemBody>()).toMatchObject({
      code: "OTP_INVALID",
      params: { attemptsLeft: 4 },
    });
    expect((await verify(anon, wrong)).json<ProblemBody>().params.attemptsLeft).toBe(3);
    expect((await verify(anon, code)).statusCode).toBe(200);
  });

  it("locks the number on the fifth wrong code, even for the right one, until the lockout ends", async () => {
    const anon = await csrfHeaders(t);
    await request(PHONE, anon);
    const code = t.sms.lastCode(E164) as string;
    const wrong = code === "000000" ? "111111" : "000000";

    for (let i = 0; i < 4; i++) expect((await verify(anon, wrong)).statusCode).toBe(400);
    const fifth = await verify(anon, wrong);
    expect(fifth.statusCode).toBe(429);
    expect(fifth.json<ProblemBody>().code).toBe("OTP_LOCKED");
    expect(Number(fifth.headers["retry-after"])).toBe(15 * 60);

    // The right code no longer works, and neither does asking for a new one.
    const right = await verify(anon, code);
    expect(right.json<ProblemBody>().code).toBe("OTP_LOCKED");
    t.clock.advance(2 * MINUTE);
    expect((await request(PHONE, anon)).json<ProblemBody>().code).toBe("OTP_LOCKED");
    // Another number is unaffected.
    expect((await request("09351112233", anon)).statusCode).toBe(202);

    t.clock.advance(15 * MINUTE);
    expect((await request(PHONE, anon)).statusCode).toBe(202);
    expect((await verify(anon, t.sms.lastCode(E164) as string)).statusCode).toBe(200);
  });

  it("refuses an expired code and a code that was never sent", async () => {
    const anon = await csrfHeaders(t);
    expect((await verify(anon, "123456")).json<ProblemBody>().code).toBe("OTP_INVALID");

    await request(PHONE, anon);
    const code = t.sms.lastCode(E164) as string;
    t.clock.advance(2 * MINUTE + 1000);
    const res = await verify(anon, code);
    expect(res.statusCode).toBe(400);
    expect(res.json<ProblemBody>().code).toBe("OTP_INVALID");
  });

  it("accepts a code only once", async () => {
    const anon = await csrfHeaders(t);
    await request(PHONE, anon);
    const code = t.sms.lastCode(E164) as string;
    expect((await verify(anon, code)).statusCode).toBe(200);
    expect((await verify(anon, code)).json<ProblemBody>().code).toBe("OTP_INVALID");
  });

  it("only one of two parallel verifications with the right code wins", async () => {
    const anon = await csrfHeaders(t);
    await request(PHONE, anon);
    const code = t.sms.lastCode(E164) as string;
    const results = await Promise.all([verify(anon, code), verify(anon, code)]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 400]);
  });

  it("makes a new code replace the old one and reset the attempts", async () => {
    const anon = await csrfHeaders(t);
    await request(PHONE, anon);
    const old = t.sms.lastCode(E164) as string;
    t.clock.advance(61 * 1000);
    await request(PHONE, anon);
    const fresh = t.sms.lastCode(E164) as string;
    if (fresh !== old) expect((await verify(anon, old)).statusCode).toBe(400);
    expect((await verify(anon, fresh)).statusCode).toBe(200);
  });

  it("enforces the resend cooldown, then the hourly limit per number", async () => {
    const anon = await csrfHeaders(t);
    expect((await request(PHONE, anon)).statusCode).toBe(202);
    const again = await request(PHONE, anon);
    expect(again.statusCode).toBe(429);
    expect(again.json<ProblemBody>()).toMatchObject({
      code: "RATE_LIMITED",
      params: { retryAfterSeconds: 60 },
    });
    expect(again.headers["retry-after"]).toBe("60");
    expect(t.sms.sent).toHaveLength(1);

    for (let i = 0; i < 4; i++) {
      t.clock.advance(61 * 1000);
      expect((await request(PHONE, anon)).statusCode).toBe(202);
    }
    t.clock.advance(61 * 1000);
    const sixth = await request(PHONE, anon);
    expect(sixth.statusCode).toBe(429);
    expect(sixth.json<ProblemBody>().code).toBe("RATE_LIMITED");
    expect(t.sms.sent).toHaveLength(5);

    t.clock.advance(60 * MINUTE);
    expect((await request(PHONE, anon)).statusCode).toBe(202);
  });

  it("limits code requests per client address across numbers", async () => {
    const anon = await csrfHeaders(t);
    for (let i = 0; i < 20; i++) {
      const phone = `0935${String(1000000 + i)}`;
      expect((await request(phone, anon)).statusCode).toBe(202);
    }
    const blocked = await request("09359999999", anon);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json<ProblemBody>().code).toBe("RATE_LIMITED");
  });

  it("reports an SMS outage as 503 and lets the user retry at once", async () => {
    const anon = await csrfHeaders(t);
    t.sms.failing = true;
    const down = await request(PHONE, anon);
    expect(down.statusCode).toBe(503);
    expect(down.json<ProblemBody>().code).toBe("SMS_UNAVAILABLE");
    expect(t.sms.sent).toEqual([]);

    t.sms.failing = false;
    expect((await request(PHONE, anon)).statusCode).toBe(202);
  });

  it("does not sign in a suspended account", async () => {
    await signIn(t, PHONE);
    await db.query("UPDATE users SET status = 'suspended' WHERE phone_e164 = $1", [E164]);
    t.clock.advance(2 * MINUTE);
    const anon = await csrfHeaders(t);
    await request(PHONE, anon);
    const res = await verify(anon, t.sms.lastCode(E164) as string);
    expect(res.statusCode).toBe(403);
    expect(res.json<ProblemBody>().code).toBe("ACCOUNT_SUSPENDED");
    expect(res.cookies.find((c) => c.name === "kif_sid")).toBeUndefined();
  });

  describe("sessions", () => {
    it("ends the session on logout and clears the cookie", async () => {
      const s = await signIn(t);
      const out = await t.inject({ method: "POST", url: "/auth/logout", headers: s.headers });
      expect(out.statusCode).toBe(204);
      expect(out.cookies.find((c) => c.name === "kif_sid")?.value).toBe("");

      // The old cookie is dead even if someone kept a copy.
      const me = await t.inject({ method: "GET", url: "/me", headers: cookieOf(s) });
      expect(me.statusCode).toBe(401);
      const audit = await db.query("SELECT 1 FROM audit_log WHERE action = 'auth.logout'");
      expect(audit.rowCount).toBe(1);
    });

    it("logs out cleanly with no session at all", async () => {
      const out = await t.inject({
        method: "POST",
        url: "/auth/logout",
        headers: await csrfHeaders(t),
      });
      expect(out.statusCode).toBe(204);
    });

    it("rotates the session id when signing in over an existing session", async () => {
      const first = await signIn(t, PHONE);
      t.clock.advance(2 * MINUTE);
      // Same browser: it still holds the old session cookie when it asks for a token, so the token is
      // bound to that session.
      const csrf = await t.inject({
        method: "GET",
        url: "/csrf",
        headers: { cookie: `kif_sid=${first.sid}` },
      });
      const csrfCookie = csrf.cookies[0];
      const anon = {
        origin: ALLOWED_ORIGIN,
        cookie: `${csrfCookie?.name ?? ""}=${csrfCookie?.value ?? ""}; kif_sid=${first.sid}`,
        "x-csrf-token": csrf.json<{ csrfToken: string }>().csrfToken,
      };
      await request(PHONE, anon);
      const res = await verify(anon, t.sms.lastCode(E164) as string);
      expect(res.statusCode).toBe(200);
      const next = res.cookies.find((c) => c.name === "kif_sid")?.value;
      expect(next).not.toBe(first.sid);
      expect(
        (await t.inject({ method: "GET", url: "/me", headers: cookieOf(first) })).statusCode,
      ).toBe(401);
    });

    it("ends an idle session and an over-age session", async () => {
      const idle = await signIn(t, PHONE);
      t.clock.advance(7 * DAY + 1000);
      expect(
        (await t.inject({ method: "GET", url: "/me", headers: cookieOf(idle) })).statusCode,
      ).toBe(401);

      const busy = await signIn(t, "09351112233");
      for (let day = 0; day < 29; day++) {
        t.clock.advance(DAY);
        expect(
          (await t.inject({ method: "GET", url: "/me", headers: cookieOf(busy) })).statusCode,
        ).toBe(200);
      }
      t.clock.advance(2 * DAY); // 31 days after sign-in, though used yesterday
      expect(
        (await t.inject({ method: "GET", url: "/me", headers: cookieOf(busy) })).statusCode,
      ).toBe(401);
    });

    it("lists a user's sessions and signs one out, but never another user's", async () => {
      const a = await signIn(t, PHONE);
      t.clock.advance(2 * MINUTE);
      const a2 = await signIn(t, PHONE);
      const other = await signIn(t, "09351112233");

      const list = await t.inject({ method: "GET", url: "/me/sessions", headers: cookieOf(a) });
      const sessions = list.json<{
        sessions: Array<{ id: string; current: boolean; ipHint: string | null }>;
      }>().sessions;
      expect(sessions).toHaveLength(2);
      expect(sessions.filter((s) => s.current)).toHaveLength(1);
      expect(sessions[0]?.ipHint).toBe("127.0.x.x");
      expect(JSON.stringify(list.json())).not.toContain(a.sid);

      const otherList = (
        await t.inject({ method: "GET", url: "/me/sessions", headers: cookieOf(other) })
      ).json<{ sessions: Array<{ id: string }> }>();
      const otherId = otherList.sessions[0]?.id as string;

      // Someone else's session id: indistinguishable from one that does not exist.
      const foreign = await t.inject({
        method: "DELETE",
        url: `/me/sessions/${otherId}`,
        headers: a.headers,
      });
      expect(foreign.statusCode).toBe(404);
      expect(
        (await t.inject({ method: "GET", url: "/me", headers: cookieOf(other) })).statusCode,
      ).toBe(200);

      const notCurrent = sessions.find((s) => !s.current);
      const ended = await t.inject({
        method: "DELETE",
        url: `/me/sessions/${notCurrent?.id ?? ""}`,
        headers: a.headers,
      });
      expect(ended.statusCode).toBe(204);
      // a2 was the newest, so `a` is the one that remained current; a2 is gone.
      const status = await Promise.all(
        [a, a2].map(
          async (s) =>
            (await t.inject({ method: "GET", url: "/me", headers: cookieOf(s) })).statusCode,
        ),
      );
      expect(status.sort()).toEqual([200, 401]);

      const missing = await t.inject({
        method: "DELETE",
        url: `/me/sessions/${newKey()}`,
        headers: a.headers,
      });
      expect(missing.statusCode).toBe(404);
      const malformed = await t.inject({
        method: "DELETE",
        url: "/me/sessions/not-a-uuid",
        headers: a.headers,
      });
      expect(malformed.statusCode).toBe(400);
    });

    it("signing out the current device through /me/sessions clears the cookie", async () => {
      const s = await signIn(t);
      const id = (
        await t.inject({ method: "GET", url: "/me/sessions", headers: cookieOf(s) })
      ).json<{ sessions: Array<{ id: string }> }>().sessions[0]?.id;
      const res = await t.inject({
        method: "DELETE",
        url: `/me/sessions/${id ?? ""}`,
        headers: s.headers,
      });
      expect(res.statusCode).toBe(204);
      expect(res.cookies.find((c) => c.name === "kif_sid")?.value).toBe("");
    });

    it("keeps at most ten sessions per user, ending the oldest", async () => {
      const all: SignedIn[] = [];
      for (let i = 0; i < 11; i++) {
        all.push(await signIn(t, PHONE));
        t.clock.advance(61 * MINUTE); // past the hourly limit on codes per number
      }
      const statuses = await Promise.all(
        all.map(
          async (s) =>
            (await t.inject({ method: "GET", url: "/me", headers: cookieOf(s) })).statusCode,
        ),
      );
      expect(statuses[0]).toBe(401);
      expect(statuses.slice(1).every((c) => c === 200)).toBe(true);
    });
  });

  describe("CSRF bound to the session", () => {
    it("rejects the pre-login token (same CSRF cookie) once a session cookie is present", async () => {
      const s = await signIn(t);
      expect(s.anonCsrfToken).not.toBe(s.csrfToken);
      const res = await t.inject({
        method: "POST",
        url: "/auth/logout",
        headers: { ...s.headers, "x-csrf-token": s.anonCsrfToken },
      });
      expect(res.statusCode).toBe(403);
      expect(res.json<ProblemBody>().code).toBe("CSRF_INVALID");
    });

    it("rejects a token minted for another session on the same CSRF cookie", async () => {
      const a = await signIn(t, PHONE);
      t.clock.advance(2 * MINUTE);
      const b = await signIn(t, "09351112233");
      // B's token (bound to B's session) used with A's session cookie and A's CSRF cookie.
      const res = await t.inject({
        method: "POST",
        url: "/auth/logout",
        headers: { ...a.headers, "x-csrf-token": b.csrfToken },
      });
      expect(res.statusCode).toBe(403);
      expect(res.json<ProblemBody>().code).toBe("CSRF_INVALID");
      // A's own token still works.
      const ok = await t.inject({ method: "POST", url: "/auth/logout", headers: a.headers });
      expect(ok.statusCode).toBe(204);
    });

    it("rejects the session token after the session ends, until a new one is fetched", async () => {
      const s = await signIn(t);
      await t.inject({ method: "POST", url: "/auth/logout", headers: s.headers });
      // The browser dropped the cookie; a new anonymous token works, the old session token does not.
      const csrfOnly = s.headers.cookie?.split("; ")[0] as string;
      const stale = await t.inject({
        method: "POST",
        url: "/auth/otp/verify",
        headers: { origin: ALLOWED_ORIGIN, cookie: csrfOnly, "x-csrf-token": s.csrfToken },
        payload: { phone: PHONE, code: "123456" },
      });
      expect(stale.json<ProblemBody>().code).toBe("CSRF_INVALID");
    });
  });

  describe("owner scoping", () => {
    it("scopes HTTP idempotency keys to the signed-in owner", async () => {
      const a = await signIn(t, PHONE);
      t.clock.advance(2 * MINUTE);
      const b = await signIn(t, "09351112233");
      const key = newKey();

      const first = await t.inject({
        method: "POST",
        url: "/test-private/who",
        headers: { ...a.headers, "idempotency-key": key },
      });
      const other = await t.inject({
        method: "POST",
        url: "/test-private/who",
        headers: { ...b.headers, "idempotency-key": key },
      });
      const replay = await t.inject({
        method: "POST",
        url: "/test-private/who",
        headers: { ...a.headers, "idempotency-key": key },
      });

      expect(first.statusCode).toBe(201);
      // The same key from another customer is a different request, not a replay of A's response.
      expect(other.statusCode).toBe(201);
      expect(other.json<{ ownerId: string }>().ownerId).not.toBe(
        first.json<{ ownerId: string }>().ownerId,
      );
      expect(replay.headers["idempotent-replayed"]).toBe("true");
      expect(replay.json()).toEqual(first.json());

      const scopes = await db.query<{ scope: string }>(
        "SELECT scope FROM http_idempotency WHERE scope LIKE 'owner:%' ORDER BY scope",
      );
      const owners = [first, other].map((r) => `owner:${r.json<{ ownerId: string }>().ownerId}`);
      expect(scopes.rows.map((r) => r.scope).sort()).toEqual(owners.sort());
    });

    it("answers 401 on a protected mutation without a session, before it can run", async () => {
      const res = await t.inject({
        method: "POST",
        url: "/test-private/who",
        headers: { ...(await csrfHeaders(t)), "idempotency-key": newKey() },
      });
      expect(res.statusCode).toBe(401);
    });
  });
});
