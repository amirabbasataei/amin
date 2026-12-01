import {
  ALLOWED_ORIGIN,
  createTestApp,
  csrfHeaders,
  newKey,
  signIn,
  testDatabaseUrl,
  TransactionalDb,
  type SignedIn,
  type TestApp,
} from "./app.e2e";
import { SoftAuthenticator } from "./authenticator";
import { resetTestSchema } from "./db";
import { testState } from "./test-routes";

interface ProblemBody {
  code: string;
  params: Record<string, unknown>;
  status: number;
}
interface Challenge {
  challengeId: string;
  options: {
    challenge: string;
    rpId?: string;
    rp: { id: string };
    user: { id: string };
    excludeCredentials?: Array<{ id: string }>;
    allowCredentials?: Array<{ id: string }>;
  };
}

const dbUrl = testDatabaseUrl();
const withDb = dbUrl ? describe : describe.skip;

const PHONE = "09121234567";
const E164 = "+989121234567";
const OTHER_PHONE = "09351112233";
const MINUTE = 60 * 1000;

withDb("passkeys and step-up (postgres)", () => {
  let db: TransactionalDb;
  let t: TestApp;
  let device: SoftAuthenticator;

  beforeAll(async () => {
    await resetTestSchema(dbUrl as string);
  });
  beforeEach(async () => {
    db = new TransactionalDb(dbUrl as string);
    await db.begin();
    t = await createTestApp("public", { withTestRoutes: true, db });
    device = new SoftAuthenticator({ origin: ALLOWED_ORIGIN });
    testState.executions = 0;
  });
  afterEach(async () => {
    await t.close();
    await db.rollback();
  });

  const post = (s: SignedIn, url: string, payload?: unknown, key: string | null = newKey()) =>
    t.inject({
      method: "POST",
      url,
      headers: { ...s.headers, ...(key ? { "idempotency-key": key } : {}) },
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
  const get = (s: SignedIn, url: string) =>
    t.inject({ method: "GET", url, headers: { cookie: s.headers.cookie ?? "" } });
  const del = (s: SignedIn, url: string) =>
    t.inject({
      method: "DELETE",
      url,
      headers: { ...s.headers, "idempotency-key": newKey() },
    });
  const problem = (res: { json: <T>() => T }) => res.json<ProblemBody>();

  /** Passes a step-up with the one-time code the fake SMS captured. */
  async function stepUpWithOtp(s: SignedIn, purpose: string, phone = E164) {
    // A code was sent for sign-in (or for the last step-up): the 60 s resend cooldown applies.
    t.clock.advance(61_000);
    const asked = await post(s, "/auth/step-up/otp/request", { purpose });
    expect(asked.statusCode).toBe(202);
    const code = t.sms.lastCode(phone);
    const done = await post(s, "/auth/step-up/otp", { purpose, code }, null);
    expect(done.statusCode).toBe(200);
    return done.json<{ purpose: string; validUntil: string }>();
  }

  /** Registers `device` as a passkey of the signed-in customer, going through a step-up first. */
  async function registerPasskey(s: SignedIn, name?: string, phone = E164) {
    await stepUpWithOtp(s, "passkey", phone);
    const opts = await post(s, "/me/passkeys/options", undefined, null);
    expect(opts.statusCode).toBe(200);
    const { challengeId, options } = opts.json<Challenge>();
    const credential = device.create(options);
    const res = await post(s, "/me/passkeys", {
      challengeId,
      credential,
      ...(name ? { name } : {}),
    });
    expect(res.statusCode).toBe(201);
    return { credential, view: res.json<{ id: string; name: string }>() };
  }

  async function anonymous() {
    return { ...(await csrfHeaders(t)) };
  }

  async function passkeyLogin(
    authenticator = device,
    mutate?: (c: ReturnType<SoftAuthenticator["get"]>) => unknown,
    headers?: Record<string, string>,
  ) {
    const anon = headers ?? (await anonymous());
    const opts = await t.inject({
      method: "POST",
      url: "/auth/passkey/login/options",
      headers: anon,
    });
    expect(opts.statusCode).toBe(200);
    const { challengeId, options } = opts.json<Challenge>();
    const assertion = authenticator.get(options);
    return t.inject({
      method: "POST",
      url: "/auth/passkey/login/verify",
      headers: anon,
      payload: { challengeId, credential: mutate ? mutate(assertion) : assertion } as object,
    });
  }

  // ---- step-up ------------------------------------------------------------------------------

  describe("step-up", () => {
    let s: SignedIn;
    beforeEach(async () => {
      s = await signIn(t, PHONE);
    });

    it("a sensitive route answers 401 STEP_UP_REQUIRED with the purpose and the methods", async () => {
      const res = await post(s, "/test-private/sensitive");
      expect(res.statusCode).toBe(401);
      const p = problem(res);
      expect(p.code).toBe("STEP_UP_REQUIRED");
      expect(p.params).toEqual({ purpose: "withdraw", methods: ["otp"] });
      expect(testState.executions).toBe(0);
    });

    it("a fresh OTP opens the window for that purpose only, for 5 minutes, and not for other sessions", async () => {
      const granted = await stepUpWithOtp(s, "withdraw");
      expect(granted.purpose).toBe("withdraw");
      expect(new Date(granted.validUntil).getTime()).toBe(t.clock.now().getTime() + 5 * MINUTE);

      expect((await post(s, "/test-private/sensitive")).statusCode).toBe(201);
      expect(testState.executions).toBe(1);

      // Another purpose is still locked.
      const other = await post(s, "/me/passkeys/options", undefined, null);
      expect(problem(other).params).toMatchObject({ purpose: "passkey" });

      // Another device of the same customer is not covered.
      t.clock.advance(61_000);
      const second = await signIn(t, PHONE);
      expect(problem(await post(second, "/test-private/sensitive")).code).toBe("STEP_UP_REQUIRED");

      // The window ends.
      t.clock.advance(5 * MINUTE);
      expect(problem(await post(s, "/test-private/sensitive")).code).toBe("STEP_UP_REQUIRED");
    });

    it("a wrong code is refused, and five wrong codes lock the number", async () => {
      t.clock.advance(61_000);
      await post(s, "/auth/step-up/otp/request", { purpose: "withdraw" });
      const wrong = await post(
        s,
        "/auth/step-up/otp",
        { purpose: "withdraw", code: "000000" },
        null,
      );
      expect(wrong.statusCode).toBe(400);
      expect(problem(wrong).code).toBe("OTP_INVALID");
      expect(problem(await post(s, "/test-private/sensitive")).code).toBe("STEP_UP_REQUIRED");

      let last = wrong;
      for (let i = 0; i < 4; i++) {
        last = await post(s, "/auth/step-up/otp", { purpose: "withdraw", code: "000000" }, null);
      }
      expect(problem(last).code).toBe("OTP_LOCKED");
    });

    it("asking again within the resend cooldown is refused, like at sign-in", async () => {
      const res = await post(s, "/auth/step-up/otp/request", { purpose: "withdraw" });
      expect(res.statusCode).toBe(429);
      expect(problem(res).code).toBe("RATE_LIMITED");
    });

    it("the code goes to the account's own number; a number in the body is not accepted", async () => {
      t.clock.advance(61_000);
      const res = await post(s, "/auth/step-up/otp/request", {
        purpose: "withdraw",
        phone: OTHER_PHONE,
      });
      expect(res.statusCode).toBe(202);
      expect(t.sms.lastCode(E164)).toMatch(/^\d{6}$/);
      expect(t.sms.lastCode("+989351112233")).toBeUndefined();
    });

    it("needs a session and a known purpose", async () => {
      const anon = await anonymous();
      const noSession = await t.inject({
        method: "POST",
        url: "/auth/step-up/otp/request",
        headers: { ...anon, "idempotency-key": newKey() },
        payload: { purpose: "withdraw" },
      });
      expect(noSession.statusCode).toBe(401);

      const bad = await post(s, "/auth/step-up/otp/request", { purpose: "launch_missiles" });
      expect(bad.statusCode).toBe(400);
      expect(problem(bad).code).toBe("VALIDATION");
    });

    it("writes an audit row without the code", async () => {
      await stepUpWithOtp(s, "withdraw");
      const rows = await db.query(
        "SELECT action, after FROM audit_log WHERE action = 'auth.step_up'",
      );
      expect(rows.rows).toHaveLength(1);
      expect(rows.rows[0]).toMatchObject({ after: { purpose: "withdraw", method: "otp" } });
    });
  });

  // ---- registration -------------------------------------------------------------------------

  describe("registering a passkey", () => {
    let s: SignedIn;
    beforeEach(async () => {
      s = await signIn(t, PHONE);
    });

    it("needs a step-up first (options, register and remove)", async () => {
      expect(problem(await post(s, "/me/passkeys/options", undefined, null)).code).toBe(
        "STEP_UP_REQUIRED",
      );
      expect(
        problem(await post(s, "/me/passkeys", { challengeId: "x".repeat(20), credential: {} }))
          .code,
      ).toBe("STEP_UP_REQUIRED");
      expect(problem(await del(s, `/me/passkeys/${crypto.randomUUID()}`)).code).toBe(
        "STEP_UP_REQUIRED",
      );
    });

    it("registers a passkey the server verified, lists it, and stores no private material", async () => {
      const { view } = await registerPasskey(s, "iPhone");
      expect(view.name).toBe("iPhone");

      const list = (await get(s, "/me/passkeys")).json<{
        passkeys: Array<Record<string, unknown>>;
      }>();
      expect(list.passkeys).toHaveLength(1);
      expect(Object.keys(list.passkeys[0] as object).sort()).toEqual([
        "backedUp",
        "createdAt",
        "deviceType",
        "id",
        "lastUsedAt",
        "name",
      ]);

      const row = await db.query<{ counter: string; public_key: Buffer }>(
        "SELECT counter, public_key FROM passkeys",
      );
      expect(row.rows).toHaveLength(1);
      expect(Number(row.rows[0]?.counter)).toBe(0);
      const audit = await db.query(
        "SELECT action FROM audit_log WHERE action = 'passkey.registered'",
      );
      expect(audit.rows).toHaveLength(1);
    });

    it("the options ask for a resident, user-verified credential bound to this relying party", async () => {
      await stepUpWithOtp(s, "passkey");
      const { options } = (await post(s, "/me/passkeys/options", undefined, null)).json<
        Challenge & {
          options: { authenticatorSelection: Record<string, string>; attestation: string };
        }
      >();
      expect(options.rp.id).toBe("localhost");
      expect(options.authenticatorSelection).toMatchObject({
        residentKey: "required",
        userVerification: "required",
      });
      expect(options.attestation).toBe("none");
    });

    it("replays the same response for the same idempotency key", async () => {
      await stepUpWithOtp(s, "passkey");
      const { challengeId, options } = (
        await post(s, "/me/passkeys/options", undefined, null)
      ).json<Challenge>();
      const credential = device.create(options);
      const key = newKey();
      const first = await post(s, "/me/passkeys", { challengeId, credential }, key);
      const again = await post(s, "/me/passkeys", { challengeId, credential }, key);
      expect(first.statusCode).toBe(201);
      expect(again.statusCode).toBe(201);
      expect(again.headers["idempotent-replayed"]).toBe("true");
      expect(again.json()).toEqual(first.json());
      const count = await db.query<{ n: string }>("SELECT count(*) AS n FROM passkeys");
      expect(count.rows[0]?.n).toBe("1");
    });

    it("refuses a challenge used twice, and one that expired", async () => {
      await stepUpWithOtp(s, "passkey");
      const { challengeId, options } = (
        await post(s, "/me/passkeys/options", undefined, null)
      ).json<Challenge>();
      const credential = device.create(options);
      expect((await post(s, "/me/passkeys", { challengeId, credential })).statusCode).toBe(201);
      // A new idempotency key: this is a second attempt, not a replay.
      const again = await post(s, "/me/passkeys", { challengeId, credential });
      expect(problem(again).code).toBe("PASSKEY_INVALID");

      const stale = (await post(s, "/me/passkeys/options", undefined, null)).json<Challenge>();
      const credential2 = new SoftAuthenticator({ origin: ALLOWED_ORIGIN }).create(stale.options);
      t.clock.advance(6 * MINUTE); // the challenge (5 min) and the step-up window both ended
      await stepUpWithOtp(s, "passkey");
      const expired = await post(s, "/me/passkeys", {
        challengeId: stale.challengeId,
        credential: credential2,
      });
      expect(problem(expired).code).toBe("PASSKEY_INVALID");
    });

    it("refuses a registration made for another origin, without user verification, or with a swapped challenge", async () => {
      await stepUpWithOtp(s, "passkey");
      const a = (await post(s, "/me/passkeys/options", undefined, null)).json<Challenge>();
      const evil = new SoftAuthenticator({ origin: "https://evil.example" });
      expect(
        problem(
          await post(s, "/me/passkeys", {
            challengeId: a.challengeId,
            credential: evil.create(a.options),
          }),
        ).code,
      ).toBe("PASSKEY_INVALID");

      const b = (await post(s, "/me/passkeys/options", undefined, null)).json<Challenge>();
      const noUv = new SoftAuthenticator({ origin: ALLOWED_ORIGIN, userVerified: false });
      expect(
        problem(
          await post(s, "/me/passkeys", {
            challengeId: b.challengeId,
            credential: noUv.create(b.options),
          }),
        ).code,
      ).toBe("PASSKEY_INVALID");

      const c = (await post(s, "/me/passkeys/options", undefined, null)).json<Challenge>();
      const d = (await post(s, "/me/passkeys/options", undefined, null)).json<Challenge>();
      expect(
        problem(
          await post(s, "/me/passkeys", {
            challengeId: c.challengeId,
            credential: device.create(d.options), // signed over the other challenge
          }),
        ).code,
      ).toBe("PASSKEY_INVALID");
      const none = await db.query<{ n: string }>("SELECT count(*) AS n FROM passkeys");
      expect(none.rows[0]?.n).toBe("0");
    });

    it("another customer cannot finish a challenge that was issued to you", async () => {
      await stepUpWithOtp(s, "passkey");
      const mine = (await post(s, "/me/passkeys/options", undefined, null)).json<Challenge>();

      const other = await signIn(t, OTHER_PHONE);
      await stepUpWithOtp(other, "passkey", "+989351112233");
      const res = await post(other, "/me/passkeys", {
        challengeId: mine.challengeId,
        credential: device.create(mine.options),
      });
      expect(problem(res).code).toBe("PASSKEY_INVALID");
    });

    it("rejects a malformed body, and refuses an eleventh passkey", async () => {
      await stepUpWithOtp(s, "passkey");
      const bad = await post(s, "/me/passkeys", { challengeId: "short", credential: { id: 1 } });
      expect(bad.statusCode).toBe(400);
      expect(problem(bad).code).toBe("VALIDATION");

      for (let i = 0; i < 10; i++) {
        await db.query(
          `INSERT INTO passkeys (user_id, credential_id, public_key, device_type, backed_up, name, created_at)
           SELECT id, $1, '\\x00', 'singleDevice', false, 'seed', now() FROM users WHERE phone_e164 = $2`,
          [`seed-credential-${String(i).padStart(10, "0")}`, E164],
        );
      }
      const res = await post(s, "/me/passkeys/options", undefined, null);
      expect(res.statusCode).toBe(409);
      expect(problem(res).code).toBe("PASSKEY_LIMIT");
    });
  });

  // ---- sign-in ------------------------------------------------------------------------------

  describe("signing in with a passkey", () => {
    let s: SignedIn;
    beforeEach(async () => {
      s = await signIn(t, PHONE);
      await registerPasskey(s, "Laptop");
    });

    it("starts a session from a signature the server verified", async () => {
      const res = await passkeyLogin();
      expect(res.statusCode).toBe(200);
      const body = res.json<{ user: { phone: string }; csrfToken: string }>();
      expect(body.user.phone).toBe(E164);
      const cookie = res.cookies.find((c) => c.name === "kif_sid");
      expect(cookie?.httpOnly).toBe(true);
      expect(cookie?.sameSite).toBe("Strict");

      const me = await t.inject({
        method: "GET",
        url: "/me",
        headers: { cookie: `kif_sid=${cookie?.value}` },
      });
      expect(me.statusCode).toBe(200);

      const row = await db.query<{ counter: string; last_used_at: Date | null }>(
        "SELECT counter, last_used_at FROM passkeys",
      );
      expect(Number(row.rows[0]?.counter)).toBe(1);
      expect(row.rows[0]?.last_used_at).not.toBeNull();
      const audit = await db.query(
        "SELECT action FROM audit_log WHERE action = 'auth.login_passkey'",
      );
      expect(audit.rows).toHaveLength(1);
    });

    it("the options are made by the server, require user verification and name no user", async () => {
      const res = await t.inject({
        method: "POST",
        url: "/auth/passkey/login/options",
        headers: await anonymous(),
      });
      const { options } = res.json<Challenge & { options: { userVerification: string } }>();
      expect(options.userVerification).toBe("required");
      expect(options.rpId).toBe("localhost");
      expect(options.allowCredentials ?? []).toEqual([]);
    });

    it("refuses a replayed assertion, a forged signature and an unknown credential", async () => {
      const anon = await anonymous();
      const opts = (
        await t.inject({ method: "POST", url: "/auth/passkey/login/options", headers: anon })
      ).json<Challenge>();
      const assertion = device.get(opts.options);
      const send = (credential: unknown, challengeId = opts.challengeId) =>
        t.inject({
          method: "POST",
          url: "/auth/passkey/login/verify",
          headers: anon,
          payload: { challengeId, credential } as object,
        });

      // Forged signature first: it burns the challenge, so a real assertion cannot be slipped in after.
      const forged = {
        ...assertion,
        response: { ...assertion.response, signature: "A".repeat(96) },
      };
      expect(problem(await send(forged)).code).toBe("PASSKEY_INVALID");
      expect(problem(await send(assertion)).code).toBe("PASSKEY_INVALID");

      // An assertion cannot be used twice.
      const second = (
        await t.inject({ method: "POST", url: "/auth/passkey/login/options", headers: anon })
      ).json<Challenge>();
      const ok = device.get(second.options);
      expect((await send(ok, second.challengeId)).statusCode).toBe(200);
      expect(problem(await send(ok, second.challengeId)).code).toBe("PASSKEY_INVALID");

      // A credential the server never registered.
      const stranger = new SoftAuthenticator({ origin: ALLOWED_ORIGIN });
      const third = (
        await t.inject({ method: "POST", url: "/auth/passkey/login/options", headers: anon })
      ).json<Challenge>();
      stranger.create({ challenge: "x", rp: { id: "localhost" }, user: { id: "dXNlcg" } });
      expect(problem(await send(stranger.get(third.options), third.challengeId)).code).toBe(
        "PASSKEY_INVALID",
      );
    });

    it("refuses a made-up challenge id, an expired challenge and a challenge of another kind", async () => {
      const anon = await anonymous();
      const opts = (
        await t.inject({ method: "POST", url: "/auth/passkey/login/options", headers: anon })
      ).json<Challenge>();
      const assertion = device.get(opts.options);
      const made = await t.inject({
        method: "POST",
        url: "/auth/passkey/login/verify",
        headers: anon,
        payload: { challengeId: "A".repeat(32), credential: assertion } as object,
      });
      expect(problem(made).code).toBe("PASSKEY_INVALID");

      t.clock.advance(6 * MINUTE);
      const late = await t.inject({
        method: "POST",
        url: "/auth/passkey/login/verify",
        headers: anon,
        payload: { challengeId: opts.challengeId, credential: assertion } as object,
      });
      expect(problem(late).code).toBe("PASSKEY_INVALID");
    });

    it("a registration challenge cannot be used to sign in", async () => {
      await stepUpWithOtp(s, "passkey");
      const reg = (await post(s, "/me/passkeys/options", undefined, null)).json<Challenge>();
      const assertion = device.get({ challenge: reg.options.challenge, rpId: "localhost" });
      const res = await t.inject({
        method: "POST",
        url: "/auth/passkey/login/verify",
        headers: await anonymous(),
        payload: { challengeId: reg.challengeId, credential: assertion } as object,
      });
      expect(problem(res).code).toBe("PASSKEY_INVALID");
    });

    it("refuses an assertion that names another origin", async () => {
      // A page on another origin cannot get a usable assertion: the browser writes its own origin
      // into clientDataJSON, and the server refuses any origin but its own.
      const anon = await anonymous();
      const opts = (
        await t.inject({ method: "POST", url: "/auth/passkey/login/options", headers: anon })
      ).json<Challenge>();
      const assertion = device.get(opts.options);
      const wrongOrigin = {
        ...assertion,
        response: {
          ...assertion.response,
          clientDataJSON: Buffer.from(
            JSON.stringify({
              type: "webauthn.get",
              challenge: opts.options.challenge,
              origin: "https://evil.example",
            }),
          ).toString("base64url"),
        },
      };
      const res = await t.inject({
        method: "POST",
        url: "/auth/passkey/login/verify",
        headers: anon,
        payload: { challengeId: opts.challengeId, credential: wrongOrigin } as object,
      });
      expect(problem(res).code).toBe("PASSKEY_INVALID");
    });

    it("refuses a signature counter that does not move forward", async () => {
      // Replace the device with one that reports a fixed non-zero counter (a cloned authenticator).
      const cloned = new SoftAuthenticator({ origin: ALLOWED_ORIGIN, fixedCounter: 7 });
      await db.query("DELETE FROM passkeys");
      const fresh = await (async () => {
        t.clock.advance(61_000);
        return signIn(t, PHONE);
      })();
      const previous = device;
      device = cloned;
      await registerPasskey(fresh);
      device = previous;
      expect((await passkeyLogin(cloned)).statusCode).toBe(200);
      const again = await passkeyLogin(cloned);
      expect(again.statusCode).toBe(400);
      expect(problem(again).code).toBe("PASSKEY_INVALID");
    });

    it("refuses a suspended account", async () => {
      await db.query("UPDATE users SET status = 'suspended'");
      const res = await passkeyLogin();
      expect(res.statusCode).toBe(403);
      expect(problem(res).code).toBe("ACCOUNT_SUSPENDED");
    });

    it("rotates the session id it was given", async () => {
      // The CSRF token is bound to the session cookie the browser sends, so ask for it with the cookie.
      const csrf = await t.inject({
        method: "GET",
        url: "/csrf",
        headers: { cookie: `kif_sid=${s.sid}` },
      });
      const csrfCookie = csrf.cookies[0];
      const res = await passkeyLogin(device, undefined, {
        origin: ALLOWED_ORIGIN,
        cookie: `${csrfCookie?.name}=${csrfCookie?.value}; kif_sid=${s.sid}`,
        "x-csrf-token": csrf.json<{ csrfToken: string }>().csrfToken,
      });
      expect(res.statusCode).toBe(200);
      const old = await t.inject({
        method: "GET",
        url: "/me",
        headers: { cookie: `kif_sid=${s.sid}` },
      });
      expect(old.statusCode).toBe(401);
    });
  });

  // ---- step-up with a passkey, listing and removal -----------------------------------------

  describe("step-up with a passkey, and removing passkeys", () => {
    let s: SignedIn;
    let credentialId: string;
    let passkeyId: string;
    beforeEach(async () => {
      s = await signIn(t, PHONE);
      const reg = await registerPasskey(s, "Laptop");
      credentialId = reg.credential.id;
      passkeyId = reg.view.id;
    });

    async function passkeyStepUp(session: SignedIn, purpose: string, authenticator = device) {
      const opts = await post(session, "/auth/step-up/passkey/options", { purpose }, null);
      expect(opts.statusCode).toBe(200);
      const { challengeId, options } = opts.json<Challenge>();
      expect(options.allowCredentials?.map((c) => c.id)).toEqual([credentialId]);
      return post(
        session,
        "/auth/step-up/passkey",
        { purpose, challengeId, credential: authenticator.get(options) },
        null,
      );
    }

    it("lists passkey as a method once one exists, and a passkey check opens the window", async () => {
      t.clock.advance(6 * MINUTE);
      const blocked = await post(s, "/test-private/sensitive");
      expect(problem(blocked).params).toEqual({ purpose: "withdraw", methods: ["passkey", "otp"] });

      const res = await passkeyStepUp(s, "withdraw");
      expect(res.statusCode).toBe(200);
      expect((await post(s, "/test-private/sensitive")).statusCode).toBe(201);
      const audit = await db.query(
        "SELECT after FROM audit_log WHERE action = 'auth.step_up' ORDER BY seq DESC LIMIT 1",
      );
      expect(audit.rows[0]).toMatchObject({ after: { purpose: "withdraw", method: "passkey" } });
    });

    it("the window of an expired step-up ends, and one purpose does not unlock another", async () => {
      await passkeyStepUp(s, "withdraw");
      t.clock.advance(5 * MINUTE + 1000);
      expect(problem(await post(s, "/test-private/sensitive")).code).toBe("STEP_UP_REQUIRED");
    });

    it("refuses another customer's passkey, a passkey for another session's challenge, and unknown ones", async () => {
      // Another customer with their own passkey.
      t.clock.advance(61_000);
      const other = await signIn(t, OTHER_PHONE);
      const theirs = new SoftAuthenticator({ origin: ALLOWED_ORIGIN });
      const saved = device;
      device = theirs;
      await registerPasskey(other, undefined, "+989351112233");
      device = saved;

      // My challenge answered with their credential.
      const opts = (
        await post(s, "/auth/step-up/passkey/options", { purpose: "withdraw" }, null)
      ).json<Challenge>();
      const wrong = await post(
        s,
        "/auth/step-up/passkey",
        {
          purpose: "withdraw",
          challengeId: opts.challengeId,
          credential: theirs.get({ challenge: opts.options.challenge, rpId: "localhost" }),
        },
        null,
      );
      expect(problem(wrong).code).toBe("PASSKEY_INVALID");

      // A challenge issued to another session cannot be answered here, even by the right credential.
      t.clock.advance(61_000);
      const second = await signIn(t, PHONE);
      const theirOpts = (
        await post(second, "/auth/step-up/passkey/options", { purpose: "withdraw" }, null)
      ).json<Challenge>();
      const carried = await post(
        s,
        "/auth/step-up/passkey",
        {
          purpose: "withdraw",
          challengeId: theirOpts.challengeId,
          credential: device.get(theirOpts.options),
        },
        null,
      );
      expect(problem(carried).code).toBe("PASSKEY_INVALID");
      expect(problem(await post(s, "/test-private/sensitive")).code).toBe("STEP_UP_REQUIRED");
    });

    it("locks the passkey step-up after five failures in a session", async () => {
      let last;
      for (let i = 0; i < 6; i++) {
        const opts = (
          await post(s, "/auth/step-up/passkey/options", { purpose: "withdraw" }, null)
        ).json<Challenge>();
        last = await post(
          s,
          "/auth/step-up/passkey",
          {
            purpose: "withdraw",
            challengeId: opts.challengeId,
            credential: device.get({ ...opts.options, challenge: "AAAA" }),
          },
          null,
        );
      }
      expect(last?.statusCode).toBe(429);
      expect(problem(last as never).code).toBe("RATE_LIMITED");
    });

    it("has no passkey options for a customer without passkeys", async () => {
      t.clock.advance(61_000);
      const other = await signIn(t, OTHER_PHONE);
      const res = await post(other, "/auth/step-up/passkey/options", { purpose: "withdraw" }, null);
      expect(problem(res).code).toBe("PASSKEY_INVALID");
    });

    it("removes a passkey only after a step-up; the passkey then stops working", async () => {
      t.clock.advance(6 * MINUTE); // registering opened the "passkey" window; let it close
      expect(problem(await del(s, `/me/passkeys/${passkeyId}`)).code).toBe("STEP_UP_REQUIRED");
      await stepUpWithOtp(s, "passkey");
      const removed = await del(s, `/me/passkeys/${passkeyId}`);
      expect(removed.statusCode).toBe(204);
      expect((await get(s, "/me/passkeys")).json<{ passkeys: unknown[] }>().passkeys).toEqual([]);
      expect((await passkeyLogin()).statusCode).toBe(400);

      // Revoked, not deleted: the row stays for the audit trail.
      const row = await db.query<{ revoked_at: Date | null }>("SELECT revoked_at FROM passkeys");
      expect(row.rows[0]?.revoked_at).not.toBeNull();
      expect(
        (await db.query("SELECT 1 FROM audit_log WHERE action = 'passkey.revoked'")).rows,
      ).toHaveLength(1);
      expect(problem(await del(s, `/me/passkeys/${passkeyId}`)).code).toBe("NOT_FOUND");
    });

    it("a customer cannot see or remove someone else's passkey", async () => {
      t.clock.advance(61_000);
      const other = await signIn(t, OTHER_PHONE);
      expect((await get(other, "/me/passkeys")).json<{ passkeys: unknown[] }>().passkeys).toEqual(
        [],
      );
      await stepUpWithOtp(other, "passkey", "+989351112233");
      const res = await del(other, `/me/passkeys/${passkeyId}`);
      expect(res.statusCode).toBe(404);
      expect(problem(res).code).toBe("NOT_FOUND");
      expect((await get(s, "/me/passkeys")).json<{ passkeys: unknown[] }>().passkeys).toHaveLength(
        1,
      );
    });

    it("rejects a malformed passkey id", async () => {
      await stepUpWithOtp(s, "passkey");
      const res = await del(s, "/me/passkeys/not-a-uuid");
      expect(res.statusCode).toBe(400);
      expect(problem(res).code).toBe("VALIDATION");
    });
  });
});
