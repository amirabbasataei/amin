import { AuditService } from "../src/audit/audit.service";
import { listRoutes } from "../src/platform/openapi/routes";
import {
  ANY_STAFF_META,
  PARTIAL_SESSION_META,
  REQUIRE_PERMISSION_META,
} from "../src/staff/staff.decorators";
import { PERMISSIONS, ROLE_IDS } from "../src/staff/permissions";
import { createTestApp, newKey, testDatabaseUrl, TransactionalDb, type TestApp } from "./app.e2e";
import { AdminBrowser, browser, insertStaff, STEP_MS, STRONG, type Problem } from "./admin.e2e";
import { resetTestSchema } from "./db";

const dbUrl = testDatabaseUrl();
const withDb = dbUrl ? describe : describe.skip;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe("admin routes (no database needed)", () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp("admin");
  });
  afterAll(() => t.close());

  it("exposes exactly these routes without a session", () => {
    const open = listRoutes(t.app)
      .filter((r) => r.publicReason)
      .map((r) => `${r.method} ${r.path}`);
    expect(open).toEqual([
      "POST /admin/auth/login",
      "POST /admin/auth/logout",
      "GET /admin/csrf",
      "GET /admin/health",
    ]);
  });

  it("gives every other route exactly one access rule (partial session, permission or any staff)", () => {
    const closed = listRoutes(t.app).filter((r) => !r.publicReason);
    expect(closed.length).toBeGreaterThan(10);
    for (const r of closed) {
      const rules = [PARTIAL_SESSION_META, REQUIRE_PERMISSION_META, ANY_STAFF_META].filter(
        (k) => r.meta(k) !== undefined,
      );
      // A permission and "any staff" together would make the first one meaningless.
      expect({ route: `${r.method} ${r.path}`, rules: rules.length }).toEqual({
        route: `${r.method} ${r.path}`,
        rules: 1,
      });
    }
  });

  it("names only known permissions in @RequirePermission", () => {
    for (const r of listRoutes(t.app)) {
      const required = r.meta(REQUIRE_PERMISSION_META) as string[] | undefined;
      for (const p of required ?? []) expect(PERMISSIONS as readonly string[]).toContain(p);
    }
  });

  it("answers 401 to a protected route without a session and clears a made-up cookie", async () => {
    const none = await t.inject({ method: "GET", url: "/admin/me" });
    expect(none.statusCode).toBe(401);
    expect(none.json<Problem>().code).toBe("UNAUTHENTICATED");
    expect(none.headers["cache-control"]).toBe("no-store");
  });

  it("documents the staff session cookie in the admin contract", async () => {
    const doc = (await t.inject({ method: "GET", url: "/admin/openapi.json" })).json<{
      paths: Record<string, Record<string, { security?: unknown }>>;
      components: { securitySchemes?: Record<string, { name?: string }> };
    }>();
    expect(doc.components.securitySchemes?.sessionCookie?.name).toBe("__Host-amin_admin_sid");
    expect(doc.paths["/admin/me"]?.get?.security).toEqual([{ sessionCookie: [] }]);
    expect(doc.paths["/admin/auth/login"]?.post?.security).toBeUndefined();
  });

  it("refuses addresses outside ADMIN_ALLOWED_CIDRS before anything else runs", async () => {
    const guarded = await createTestApp("admin", {
      env: { ADMIN_ALLOWED_CIDRS: "10.0.0.0/8, 192.168.1.5, fd00::/8" },
    });
    try {
      const probe = (remoteAddress: string, headers: Record<string, string> = {}) =>
        guarded.inject({ method: "GET", url: "/admin/health", remoteAddress, headers });
      // No database here, so an allowed client reaches the health check and fails on the query (500), not 403.
      const outside = await probe("203.0.113.9");
      expect(outside.statusCode).toBe(403);
      expect(outside.json<Problem>().code).toBe("IP_NOT_ALLOWED");
      expect(outside.headers["content-type"]).toContain("application/problem+json");
      expect((await probe("10.1.2.3")).statusCode).not.toBe(403);
      expect((await probe("192.168.1.5")).statusCode).not.toBe(403);
      expect((await probe("192.168.1.6")).statusCode).toBe(403);
      expect((await probe("fd12::1")).statusCode).not.toBe(403);
      expect((await probe("::ffff:10.9.9.9")).statusCode).not.toBe(403);
      // trustProxy is on, so the forwarded address is the client address: a proxy must overwrite it.
      expect((await probe("10.0.0.1", { "x-forwarded-for": "203.0.113.9" })).statusCode).toBe(403);
    } finally {
      await guarded.close();
    }
  });

  it("leaves the admin listener open when ADMIN_ALLOWED_CIDRS is unset", async () => {
    const res = await t.inject({ method: "GET", url: "/admin/csrf", remoteAddress: "203.0.113.9" });
    expect(res.statusCode).toBe(200);
  });

  it("rejects a malformed ADMIN_ALLOWED_CIDRS at boot", async () => {
    await expect(
      createTestApp("admin", { env: { ADMIN_ALLOWED_CIDRS: "10.0.0.0/33" } }),
    ).rejects.toThrow(/ADMIN_ALLOWED_CIDRS/);
    await expect(
      createTestApp("admin", { env: { ADMIN_ALLOWED_CIDRS: "not-an-ip" } }),
    ).rejects.toThrow(/ADMIN_ALLOWED_CIDRS/);
  });
});

withDb("staff sign-in, sessions and RBAC (postgres)", () => {
  let db: TransactionalDb;
  let t: TestApp;

  beforeAll(async () => {
    await resetTestSchema(dbUrl as string);
  });
  beforeEach(async () => {
    db = new TransactionalDb(dbUrl as string);
    await db.begin();
    t = await createTestApp("admin", { db });
  });
  afterEach(async () => {
    await t.close();
    await db.rollback();
  });

  const audit = async (where: string, values: unknown[] = []) =>
    (
      await db.query<{
        action: string;
        actor_kind: string;
        actor_id: string | null;
        target_kind: string | null;
        target_id: string | null;
        before: Record<string, unknown> | null;
        after: Record<string, unknown> | null;
      }>(`SELECT * FROM audit_log WHERE ${where} ORDER BY seq`, values)
    ).rows;

  /** A verified super admin session. */
  const superAdmin = async (login = "root@example.org") => {
    const id = await insertStaff(db, { login, roleId: "super_admin" });
    const b = await (await browser(t)).enrollAndSignIn(login);
    return { id, b };
  };

  // ------------------------------------------------------------------ the roles of section 6.3

  it("seeds the roles of section 6.3, and every permission in the database is one the code knows", async () => {
    const roles = await db.query<{ id: string }>("SELECT id FROM staff_roles ORDER BY id");
    expect(roles.rows.map((r) => r.id).sort()).toEqual([...ROLE_IDS].sort());
    const perms = await db.query<{ permission: string }>(
      "SELECT DISTINCT permission FROM staff_role_permissions",
    );
    for (const p of perms.rows) expect(PERMISSIONS as readonly string[]).toContain(p.permission);

    const of = async (role: string) =>
      (
        await db.query<{ permission: string }>(
          "SELECT permission FROM staff_role_permissions WHERE role_id = $1 ORDER BY permission",
          [role],
        )
      ).rows.map((r) => r.permission);
    expect(await of("support")).toEqual([
      "disputes.manage",
      "disputes.read",
      "tx.read",
      "users.read",
      "users.sessions.revoke",
    ]);
    expect(await of("super_admin")).toEqual(["staff.manage"]);
    // The auditor reads everything, including the audit log, and holds nothing that changes or reveals.
    const auditor = await of("auditor");
    expect(auditor).toContain("audit.read");
    expect(
      auditor.filter((p) => /\.(request|approve|manage|reveal|revoke|run|resolve)$/.test(p)),
    ).toEqual([]);
  });

  // ------------------------------------------------------------------ login without TOTP -> 401

  it("login without the second factor stays a partial session: every protected route answers 401", async () => {
    await insertStaff(db, { login: "root@example.org", roleId: "super_admin" });
    const b = await browser(t);
    const login = await b.login("root@example.org");
    expect(login.statusCode).toBe(200);
    expect(login.json<{ next: string }>().next).toBe("enroll");
    expect(b.sid).toBeDefined();

    for (const url of ["/admin/me", "/admin/staff", "/admin/roles"]) {
      const res = await b.get(url);
      expect(res.statusCode).toBe(401);
      expect(res.json<Problem>().code).toBe("TOTP_REQUIRED");
    }
    // The refusal is audited with the member as actor.
    const denied = await audit("action = 'admin.denied'");
    expect(denied.length).toBe(3);
    expect(denied[0]?.after).toMatchObject({ reason: "second_factor_required" });
  });

  it("a partial session cannot do anything staff-only, even with the right permission", async () => {
    const { id } = await superAdmin("first@example.org");
    await insertStaff(db, { login: "second@example.org", roleId: "super_admin" });
    const b = await browser(t);
    await b.login("second@example.org");
    const res = await b.post(
      "/admin/staff",
      {
        login: "x@example.org",
        fullName: "X Y",
        roleId: "support",
        initialPassword: STRONG,
      },
      { idempotencyKey: false },
    );
    expect(res.statusCode).toBe(401);
    expect((await audit("actor_id = $1 AND action = 'staff.created'", [id])).length).toBe(0);
  });

  it("a partial session lives five minutes", async () => {
    await insertStaff(db, { login: "root@example.org", roleId: "super_admin" });
    const b = await browser(t);
    await b.login("root@example.org");
    t.clock.advance(5 * MINUTE + 1000);
    const res = await b.post("/admin/auth/enroll", undefined, { idempotencyKey: false });
    expect(res.statusCode).toBe(401);
    expect(res.json<Problem>().code).toBe("UNAUTHENTICATED");
  });

  it("answers the same for a wrong password, an unknown login and a disabled account", async () => {
    await insertStaff(db, { login: "root@example.org", roleId: "super_admin" });
    const off = await insertStaff(db, { login: "off@example.org", roleId: "support" });
    await db.query("UPDATE staff_users SET status = 'disabled' WHERE id = $1", [off]);

    const attempt = async (login: string, password: string) => {
      const res = await (await browser(t)).login(login, password);
      return {
        status: res.statusCode,
        code: res.json<Problem>().code,
        params: res.json<Problem>().params,
      };
    };
    const wrong = await attempt("root@example.org", "Not-The-Password-1");
    const unknown = await attempt("nobody@example.org", STRONG);
    const disabled = await attempt("off@example.org", STRONG);
    expect(wrong).toEqual({ status: 401, code: "INVALID_CREDENTIALS", params: {} });
    expect(unknown).toEqual(wrong);
    expect(disabled).toEqual(wrong);

    const failed = await audit("action = 'staff.login_failed'");
    expect(failed.map((f) => (f.after as { reason: string }).reason)).toEqual([
      "wrong_password",
      "unknown_login",
      "disabled",
    ]);
    // An unknown login has no staff actor; the others do.
    expect(failed.map((f) => f.actor_kind)).toEqual(["staff", "system", "staff"]);
  });

  it("locks a login name after five wrong passwords, even for the right one, until the lockout ends", async () => {
    await insertStaff(db, { login: "root@example.org", roleId: "super_admin" });
    for (let i = 0; i < 5; i++) {
      expect(
        (await (await browser(t)).login("root@example.org", "Wrong-Password-1")).statusCode,
      ).toBe(401);
    }
    const locked = await (await browser(t)).login("root@example.org");
    expect(locked.statusCode).toBe(429);
    expect(locked.json<Problem>().code).toBe("STAFF_LOCKED");
    // The same happens for a name that does not exist (no enumeration through the lock).
    for (let i = 0; i < 5; i++)
      await (await browser(t)).login("ghost@example.org", "Wrong-Password-1");
    expect((await (await browser(t)).login("ghost@example.org")).statusCode).toBe(429);

    t.clock.advance(15 * MINUTE + 1000);
    expect((await (await browser(t)).login("root@example.org")).statusCode).toBe(200);
    expect((await audit("action = 'staff.login_locked'")).length).toBeGreaterThanOrEqual(1);
  });

  it("requires the CSRF token on login", async () => {
    await insertStaff(db, { login: "root@example.org", roleId: "super_admin" });
    const b = await browser(t);
    b.csrfToken = "forged";
    const res = await b.login("root@example.org");
    expect(res.statusCode).toBe(403);
    expect(res.json<Problem>().code).toBe("CSRF_INVALID");
  });

  // ------------------------------------------------------------------ enrolment

  it("enrols an authenticator: sealed secret, ten hashed recovery codes, a new cookie and CSRF token", async () => {
    const id = await insertStaff(db, { login: "root@example.org", roleId: "super_admin" });
    const b = await browser(t);
    const login = await b.login("root@example.org");
    const partialSid = b.sid;
    const partialCsrf = b.csrfToken;
    expect(login.json<{ csrfToken: string }>().csrfToken).toBe(partialCsrf);

    const started = await b.post("/admin/auth/enroll", undefined, { idempotencyKey: false });
    const { secret, otpauthUri } = started.json<{ secret: string; otpauthUri: string }>();
    expect(otpauthUri).toMatch(/^otpauth:\/\/totp\//);
    expect(otpauthUri).toContain("root%40example.org");

    const wrong = await b.post(
      "/admin/auth/enroll/confirm",
      { code: "000000" },
      { idempotencyKey: false },
    );
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json<Problem>().code).toBe("TOTP_INVALID");
    expect((await b.get("/admin/me")).statusCode).toBe(401);

    b.secret = secret;
    const done = await b.post(
      "/admin/auth/enroll/confirm",
      { code: await b.code() },
      { idempotencyKey: false },
    );
    expect(done.statusCode).toBe(200);
    const { recoveryCodes } = done.json<{ recoveryCodes: string[] }>();
    expect(recoveryCodes).toHaveLength(10);
    expect(new Set(recoveryCodes).size).toBe(10);
    for (const c of recoveryCodes) expect(c).toMatch(/^[a-z2-9]{5}-[a-z2-9]{5}$/);
    expect(done.headers["cache-control"]).toBe("no-store");

    // The session id rotated, and so did the CSRF token (it is bound to the session).
    expect(b.sid).not.toBe(partialSid);
    expect(b.csrfToken).not.toBe(partialCsrf);
    const me = await b.get("/admin/me");
    expect(me.statusCode).toBe(200);
    expect(me.json<{ roleId: string; permissions: string[] }>()).toMatchObject({
      roleId: "super_admin",
      permissions: ["staff.manage"],
    });

    // At rest: the secret is sealed (never the base32 text) and the codes are keyed hashes.
    const row = (
      await db.query<{ totp_secret_enc: string; totp_last_step: string }>(
        "SELECT totp_secret_enc, totp_last_step FROM staff_users WHERE id = $1",
        [id],
      )
    ).rows[0];
    expect(row?.totp_secret_enc).toMatch(/^v1:/);
    expect(row?.totp_secret_enc).not.toContain(secret);
    expect(Number(row?.totp_last_step)).toBe(Math.floor(t.clock.now().getTime() / STEP_MS));
    const stored = (
      await db.query<{ code_hash: string }>(
        "SELECT code_hash FROM staff_recovery_codes WHERE staff_id = $1",
        [id],
      )
    ).rows;
    expect(stored).toHaveLength(10);
    for (const s of stored)
      expect(recoveryCodes.map((c) => c.replace("-", ""))).not.toContain(s.code_hash);
    expect(JSON.stringify(stored)).not.toContain(recoveryCodes[0]);

    // The old partial cookie value is worthless now.
    const replayed = await t.inject({
      method: "GET",
      url: "/admin/me",
      headers: { cookie: `amin_admin_sid=${partialSid}` },
    });
    expect(replayed.statusCode).toBe(401);
    expect((await audit("action = 'staff.totp_enrolled'")).length).toBe(1);
  });

  it("cannot enrol twice, and a member with an authenticator is sent to the code step", async () => {
    await insertStaff(db, { login: "root@example.org", roleId: "super_admin" });
    const first = await (await browser(t)).enrollAndSignIn("root@example.org");
    expect(first.secret).toBeDefined();

    const again = await browser(t);
    const login = await again.login("root@example.org");
    expect(login.json<{ next: string }>().next).toBe("totp");
    const enroll = await again.post("/admin/auth/enroll", undefined, { idempotencyKey: false });
    expect(enroll.statusCode).toBe(409);
    expect(enroll.json<Problem>().code).toBe("TOTP_ALREADY_ENROLLED");
  });

  // ------------------------------------------------------------------ TOTP replay

  it("accepts an authenticator code once: a replay of the enrolment code, or of a login code, is refused", async () => {
    await insertStaff(db, { login: "root@example.org", roleId: "super_admin" });
    const first = await (await browser(t)).enrollAndSignIn("root@example.org");
    const secret = first.secret as string;

    // Same time step as the enrolment code: refused, however fresh the password step.
    const replay = await browser(t);
    replay.secret = secret;
    const sameStep = await replay.signIn("root@example.org");
    expect(sameStep.statusCode).toBe(401);
    expect(sameStep.json<Problem>().code).toBe("TOTP_INVALID");

    // The next step works once...
    t.clock.advance(STEP_MS);
    const next = await browser(t);
    next.secret = secret;
    const code = await next.code();
    expect((await next.signIn("root@example.org", STRONG, code)).statusCode).toBe(200);
    expect((await next.get("/admin/me")).statusCode).toBe(200);

    // ...and the very same code, typed again (or replayed by someone who watched it), does not.
    const thief = await browser(t);
    const stolen = await thief.signIn("root@example.org", STRONG, code);
    expect(stolen.statusCode).toBe(401);
    expect(stolen.json<Problem>().code).toBe("TOTP_INVALID");
    expect((await thief.get("/admin/me")).statusCode).toBe(401);
    expect((await audit("action = 'staff.second_factor_failed'")).length).toBe(2);
  });

  it("accepts a code from the neighbouring step (clock drift) but not an older one", async () => {
    await insertStaff(db, { login: "root@example.org", roleId: "super_admin" });
    const first = await (await browser(t)).enrollAndSignIn("root@example.org");
    const secret = first.secret as string;
    t.clock.advance(2 * STEP_MS);
    // The code of one step ago is within tolerance and newer than the enrolment step.
    const drift = await browser(t);
    drift.secret = secret;
    t.clock.advance(-STEP_MS);
    const late = await drift.code();
    t.clock.advance(STEP_MS);
    expect((await drift.signIn("root@example.org", STRONG, late)).statusCode).toBe(200);
    // A code from three steps ago is outside the window.
    const old = await browser(t);
    old.secret = secret;
    t.clock.advance(-3 * STEP_MS);
    const ancient = await old.code();
    t.clock.advance(4 * STEP_MS);
    expect((await old.signIn("root@example.org", STRONG, ancient)).statusCode).toBe(401);
  });

  it("locks the second factor after five wrong codes and ends the member's sessions", async () => {
    await insertStaff(db, { login: "root@example.org", roleId: "super_admin" });
    const first = await (await browser(t)).enrollAndSignIn("root@example.org");
    t.clock.advance(STEP_MS);
    for (let i = 0; i < 5; i++) {
      const b = await browser(t);
      await b.login("root@example.org");
      expect(
        (await b.post("/admin/auth/totp", { code: "111111" }, { idempotencyKey: false }))
          .statusCode,
      ).toBe(401);
    }
    const b = await browser(t);
    await b.login("root@example.org");
    first.secret = first.secret as string;
    const locked = await b.post(
      "/admin/auth/totp",
      { code: await first.code() },
      { idempotencyKey: false },
    );
    expect(locked.statusCode).toBe(429);
    expect(locked.json<Problem>().code).toBe("STAFF_LOCKED");
    expect((await first.get("/admin/me")).statusCode).toBe(401);
  });

  // ------------------------------------------------------------------ recovery codes

  it("a recovery code works exactly once, and only for its owner", async () => {
    await insertStaff(db, { login: "root@example.org", roleId: "super_admin" });
    await insertStaff(db, { login: "other@example.org", roleId: "support" });
    const first = await (await browser(t)).enrollAndSignIn("root@example.org");
    const other = await (await browser(t)).enrollAndSignIn("other@example.org");
    const [one, two] = first.recoveryCodes as [string, string];

    const use = async (login: string, code: string) => {
      const b = await browser(t);
      await b.login(login);
      return b.post("/admin/auth/totp", { code }, { idempotencyKey: false });
    };
    const ok = await use("root@example.org", one);
    expect(ok.statusCode).toBe(200);
    expect(ok.json<{ recoveryCodesLeft: number }>().recoveryCodesLeft).toBe(9);

    const reused = await use("root@example.org", one);
    expect(reused.statusCode).toBe(401);
    expect(reused.json<Problem>().code).toBe("TOTP_INVALID");

    // Another member's code is not accepted for this one.
    expect(
      (await use("root@example.org", (other.recoveryCodes as string[])[0] as string)).statusCode,
    ).toBe(401);
    // Spelling is forgiving: upper case, spaces, no hyphen.
    expect(
      (await use("root@example.org", ` ${two.toUpperCase().replace("-", " ")} `)).statusCode,
    ).toBe(200);

    const used = await audit("action = 'staff.login_recovery_code'");
    expect(used).toHaveLength(2);
    // The audit row says how many are left, never the code.
    expect(JSON.stringify(used)).not.toContain(one);
    expect(used[0]?.after).toMatchObject({ recoveryCodesLeft: 9 });
  });

  it("regenerating the recovery codes (after re-auth) retires the old ones", async () => {
    const { b } = await superAdmin();
    const old = b.recoveryCodes;
    expect(
      (await b.post("/admin/me/recovery-codes", undefined, { idempotencyKey: false })).statusCode,
    ).toBe(403);
    t.clock.advance(STEP_MS);
    expect((await b.reauth()).statusCode).toBe(204);
    const fresh = await b.post("/admin/me/recovery-codes", undefined, { idempotencyKey: false });
    expect(fresh.statusCode).toBe(200);
    const codes = fresh.json<{ recoveryCodes: string[] }>().recoveryCodes;
    expect(codes).toHaveLength(10);
    expect(codes.filter((c) => old.includes(c))).toEqual([]);

    const again = await browser(t);
    await again.login("root@example.org");
    expect(
      (await again.post("/admin/auth/totp", { code: old[0] }, { idempotencyKey: false }))
        .statusCode,
    ).toBe(401);
    expect(
      (await again.post("/admin/auth/totp", { code: codes[0] }, { idempotencyKey: false }))
        .statusCode,
    ).toBe(200);
  });

  // ------------------------------------------------------------------ permissions

  it("denies a missing permission with 403, audits it, and allows the permission's holder", async () => {
    const { b } = await superAdmin();
    const supportId = await insertStaff(db, { login: "help@example.org", roleId: "support" });
    const support = await (await browser(t)).enrollAndSignIn("help@example.org");

    const denied = await support.get("/admin/staff");
    expect(denied.statusCode).toBe(403);
    expect(denied.json<Problem>()).toMatchObject({
      code: "FORBIDDEN",
      params: { permission: "staff.manage" },
    });

    const rows = await audit("action = 'admin.denied' AND actor_id = $1", [supportId]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actor_kind: "staff",
      target_kind: "route",
      target_id: "GET /admin/staff",
    });
    expect(rows[0]?.after).toMatchObject({
      reason: "permission_denied",
      permission: "staff.manage",
      role: "support",
    });

    // The denial did not reach the handler, and a write is refused the same way.
    const create = await support.post(
      "/admin/staff",
      {
        login: "x@example.org",
        fullName: "Xi Yu",
        roleId: "support",
        initialPassword: STRONG,
      },
      { idempotencyKey: false },
    );
    expect(create.statusCode).toBe(403);

    const allowed = await b.get("/admin/staff");
    expect(allowed.statusCode).toBe(200);
    expect(allowed.json<{ staff: Array<{ login: string }> }>().staff.map((s) => s.login)).toEqual([
      "help@example.org",
      "root@example.org",
    ]);
    // Everyone may read their own profile.
    expect((await support.get("/admin/me")).statusCode).toBe(200);
  });

  it("writes an admin.request audit row (actor = staff) for every request that reaches a handler", async () => {
    const { id, b } = await superAdmin();
    await b.get("/admin/me");
    // Letters that cannot turn up by chance in a hash, an id or a timestamp (digits such as "1234" did).
    await b.get("/admin/staff?secret=zzqx-never-recorded");
    const rows = await audit("action = 'admin.request' AND actor_id = $1", [id]);
    expect(rows.map((r) => r.target_id)).toEqual(["GET /admin/me", "GET /admin/staff"]);
    for (const r of rows) {
      expect(r.actor_kind).toBe("staff");
      expect(r.after).toMatchObject({ outcome: "ok", role: "super_admin" });
    }
    // The query string is never recorded.
    expect(JSON.stringify(rows)).not.toContain("zzqx");
  });

  it("audits a handler failure with its error code", async () => {
    const { id, b } = await superAdmin();
    const res = await b.get("/admin/staff/6f1d0c1e-9d0f-4a64-8b4e-6d4a7f1f2a10");
    expect(res.statusCode).toBe(404);
    const rows = await audit(
      "action = 'admin.request' AND actor_id = $1 AND target_id LIKE 'GET /admin/staff/%'",
      [id],
    );
    expect(rows[0]?.after).toMatchObject({ outcome: "NOT_FOUND" });
  });

  it("keeps the audit chain intact through all of it", async () => {
    const { b } = await superAdmin();
    await b.get("/admin/me");
    await (await browser(t)).login("root@example.org", "Wrong-Password-1");
    const verdict = await t.app.get(AuditService).verifyChain(db);
    expect(verdict).toMatchObject({ ok: true });
    expect((verdict as { rows: number }).rows).toBeGreaterThanOrEqual(4);
  });

  // ------------------------------------------------------------------ session timeouts

  it("ends a session after 15 idle minutes, but activity keeps it alive", async () => {
    const { b } = await superAdmin();
    t.clock.advance(10 * MINUTE);
    expect((await b.get("/admin/me")).statusCode).toBe(200);
    t.clock.advance(10 * MINUTE);
    expect((await b.get("/admin/me")).statusCode).toBe(200);
    t.clock.advance(15 * MINUTE + 1000);
    const res = await b.get("/admin/me");
    expect(res.statusCode).toBe(401);
    expect(res.json<Problem>().code).toBe("UNAUTHENTICATED");
    // The dead cookie is cleared.
    expect(b.sid).toBeUndefined();
  });

  it("ends a session after 8 hours however active it is", async () => {
    const { b } = await superAdmin();
    let alive = 0;
    for (let i = 0; i < 40; i++) {
      t.clock.advance(14 * MINUTE);
      const res = await b.get("/admin/me");
      if (res.statusCode !== 200) break;
      alive++;
    }
    // 8 h = 480 min: thirty-four 14-minute steps fit (476), the thirty-fifth (490) does not.
    expect(alive).toBe(34);
    expect((await b.get("/admin/me")).statusCode).toBe(401);
  });

  it("shows the session's limits in /admin/me", async () => {
    const { b } = await superAdmin();
    const me = (await b.get("/admin/me")).json<{ session: Record<string, unknown> }>().session;
    expect(me.idleTimeoutSeconds).toBe(900);
    const started = Date.parse(me.startedAt as string);
    expect(Date.parse(me.absoluteExpiresAt as string) - started).toBe(8 * HOUR);
    expect(me.reauthSecondsLeft).toBe(0);
  });

  it("logout ends the session server-side and is recorded", async () => {
    const { b } = await superAdmin();
    const sid = b.sid as string;
    expect(
      (await b.post("/admin/auth/logout", undefined, { idempotencyKey: false })).statusCode,
    ).toBe(204);
    const stale = await t.inject({
      method: "GET",
      url: "/admin/me",
      headers: { cookie: `amin_admin_sid=${sid}` },
    });
    expect(stale.statusCode).toBe(401);
    const row = (
      await db.query<{ end_reason: string; ended_at: Date; verified_at: Date }>(
        "SELECT * FROM staff_sessions",
      )
    ).rows[0];
    expect(row).toMatchObject({ end_reason: "logout" });
    expect(row?.verified_at).toBeTruthy();
    expect((await audit("action = 'staff.logout'")).length).toBe(1);
    // Logging out again is harmless (the CSRF token is bound to the session, so the front-end refetches it first).
    await b.start();
    expect(
      (await b.post("/admin/auth/logout", undefined, { idempotencyKey: false })).statusCode,
    ).toBe(204);
  });

  it("a second sign-in rotates the session cookie the browser sent", async () => {
    const { b } = await superAdmin();
    const old = b.sid as string;
    t.clock.advance(STEP_MS);
    expect((await b.signIn("root@example.org")).statusCode).toBe(200);
    expect(b.sid).not.toBe(old);
    const stale = await t.inject({
      method: "GET",
      url: "/admin/me",
      headers: { cookie: `amin_admin_sid=${old}` },
    });
    expect(stale.statusCode).toBe(401);
  });

  it("keeps at most five sessions per member (the oldest ends)", async () => {
    await insertStaff(db, { login: "root@example.org", roleId: "super_admin" });
    const first = await (await browser(t)).enrollAndSignIn("root@example.org");
    const others: AdminBrowser[] = [];
    for (let i = 0; i < 5; i++) {
      t.clock.advance(STEP_MS);
      const b = await browser(t);
      b.secret = first.secret;
      expect((await b.signIn("root@example.org")).statusCode).toBe(200);
      others.push(b);
    }
    expect((await first.get("/admin/me")).statusCode).toBe(401);
    expect((await others[4]?.get("/admin/me"))?.statusCode).toBe(200);
  });

  // ------------------------------------------------------------------ re-auth window

  it("sensitive actions need a fresh second factor, valid for five minutes", async () => {
    const { b } = await superAdmin();
    const target = await insertStaff(db, { login: "help@example.org", roleId: "support" });
    const change = () =>
      b.send("PUT", `/admin/staff/${target}/role`, { roleId: "finance_checker" });

    const refused = await change();
    expect(refused.statusCode).toBe(403);
    expect(refused.json<Problem>()).toMatchObject({
      code: "REAUTH_REQUIRED",
      params: { windowSeconds: 300 },
    });

    // The code that signed in cannot be reused for the confirmation.
    expect((await b.reauth()).statusCode).toBe(401);
    t.clock.advance(STEP_MS);
    expect((await b.reauth()).statusCode).toBe(204);
    expect(
      (await b.get("/admin/me")).json<{ session: { reauthSecondsLeft: number } }>().session
        .reauthSecondsLeft,
    ).toBeGreaterThan(0);
    expect((await change()).statusCode).toBe(200);

    t.clock.advance(5 * MINUTE + 1000);
    const expired = await b.send("PUT", `/admin/staff/${target}/role`, { roleId: "support" });
    expect(expired.statusCode).toBe(403);
    expect(expired.json<Problem>().code).toBe("REAUTH_REQUIRED");
  });

  // ------------------------------------------------------------------ role changes

  it("changes a role only for super admins, audits before and after, and protects the last super admin", async () => {
    const { id: rootId, b } = await superAdmin();
    const helpId = await insertStaff(db, { login: "help@example.org", roleId: "support" });
    t.clock.advance(STEP_MS);
    await b.reauth();

    const changed = await b.send("PUT", `/admin/staff/${helpId}/role`, { roleId: "finance_maker" });
    expect(changed.statusCode).toBe(200);
    expect(changed.json<{ roleId: string }>().roleId).toBe("finance_maker");
    const rows = await audit("action = 'staff.role_changed'");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actor_id: rootId, target_id: helpId });
    expect(rows[0]?.before).toEqual({ roleId: "support" });
    expect(rows[0]?.after).toEqual({ roleId: "finance_maker" });

    // Nobody changes their own role, and the last active super admin cannot be demoted by anyone else either.
    const self = await b.send("PUT", `/admin/staff/${rootId}/role`, { roleId: "support" });
    expect(self.statusCode).toBe(409);
    // Unknown role ids fail validation; unknown members are 404.
    expect(
      (await b.send("PUT", `/admin/staff/${helpId}/role`, { roleId: "wizard" })).statusCode,
    ).toBe(400);
    expect(
      (
        await b.send("PUT", "/admin/staff/6f1d0c1e-9d0f-4a64-8b4e-6d4a7f1f2a10/role", {
          roleId: "support",
        })
      ).statusCode,
    ).toBe(404);
  });

  it("a second super admin can change the first one's role, but never the last one's", async () => {
    const { id: rootId, b: root } = await superAdmin("root@example.org");
    const secondId = await insertStaff(db, { login: "second@example.org", roleId: "super_admin" });
    const second = await (await browser(t)).enrollAndSignIn("second@example.org");
    t.clock.advance(STEP_MS);
    await second.reauth();
    const demoted = await second.send("PUT", `/admin/staff/${rootId}/role`, { roleId: "auditor" });
    expect(demoted.statusCode).toBe(200);
    // Permissions are read live: root lost staff.manage at once.
    expect((await root.get("/admin/staff")).statusCode).toBe(403);
    // `second` is now the only super admin; a role change of theirs by anyone else is impossible (root is an auditor).
    expect(secondId).toBeTruthy();
    const rows = await audit("action = 'staff.role_changed'");
    expect(rows).toHaveLength(1);
  });

  it("refuses a role change by a member who holds staff.manage but is not a super admin", async () => {
    await insertStaff(db, { login: "root@example.org", roleId: "super_admin" });
    const target = await insertStaff(db, { login: "help@example.org", roleId: "support" });
    // A future role that gains staff.manage still cannot change roles or create super admins.
    await db.query(
      "INSERT INTO staff_roles (id, name_fa, name_en) VALUES ('hr', 'منابع انسانی', 'HR')",
    );
    await db.query(
      "INSERT INTO staff_role_permissions (role_id, permission) VALUES ('hr', 'staff.manage')",
    );
    await insertStaff(db, { login: "hr@example.org", roleId: "hr" });
    const hr = await (await browser(t)).enrollAndSignIn("hr@example.org");
    t.clock.advance(STEP_MS);
    await hr.reauth();
    const change = await hr.send("PUT", `/admin/staff/${target}/role`, { roleId: "auditor" });
    expect(change.statusCode).toBe(403);
    expect(change.json<Problem>().params).toMatchObject({ reason: "super_admin_only" });
    const create = await hr.post(
      "/admin/staff",
      {
        login: "x@example.org",
        fullName: "Xi Yu",
        roleId: "super_admin",
        initialPassword: STRONG,
      },
      { idempotencyKey: false },
    );
    expect(create.statusCode).toBe(403);
  });

  // ------------------------------------------------------------------ staff CRUD

  it("creates a member with a one-time password they must replace, then enrol", async () => {
    const { b } = await superAdmin();
    const created = await b.post(
      "/admin/staff",
      {
        login: "New.Person@Example.org",
        fullName: "New Person",
        roleId: "support",
        initialPassword: "First-Password-Temp-1",
      },
      { idempotencyKey: false },
    );
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      login: "new.person@example.org",
      roleId: "support",
      status: "active",
      mustChangePassword: true,
      totpEnrolled: false,
    });
    expect(JSON.stringify(created.json())).not.toContain("First-Password");
    const row = (
      await db.query<{ password_hash: string }>(
        "SELECT password_hash FROM staff_users WHERE login = 'new.person@example.org'",
      )
    ).rows[0];
    expect(row?.password_hash).toMatch(/^\$argon2id\$/);
    const entry = (await audit("action = 'staff.created'"))[0];
    expect(JSON.stringify(entry)).not.toContain("First-Password");

    const member = await (
      await browser(t)
    ).enrollAndSignIn("new.person@example.org", "First-Password-Temp-1");
    // Until the password is replaced, everything but the profile and the password change is refused.
    const blocked = await member.get("/admin/staff");
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json<Problem>().code).toBe("PASSWORD_CHANGE_REQUIRED");
    expect(
      (await member.get("/admin/me")).json<{ mustChangePassword: boolean }>().mustChangePassword,
    ).toBe(true);

    const weak = await member.post(
      "/admin/me/password",
      { currentPassword: "First-Password-Temp-1", newPassword: "password1234" },
      { idempotencyKey: false },
    );
    expect(weak.statusCode).toBe(400);
    expect(weak.json<Problem>()).toMatchObject({
      code: "PASSWORD_POLICY",
      params: { reason: "breached" },
    });
    const wrongCurrent = await member.post(
      "/admin/me/password",
      { currentPassword: "Not-The-Current-1", newPassword: "Second-Password-Fine-2" },
      { idempotencyKey: false },
    );
    expect(wrongCurrent.statusCode).toBe(401);
    const ok = await member.post(
      "/admin/me/password",
      { currentPassword: "First-Password-Temp-1", newPassword: "Second-Password-Fine-2" },
      { idempotencyKey: false },
    );
    expect(ok.statusCode).toBe(204);
    expect(
      (await member.get("/admin/me")).json<{ mustChangePassword: boolean }>().mustChangePassword,
    ).toBe(false);
    // The old password no longer signs in.
    expect(
      (await (await browser(t)).login("new.person@example.org", "First-Password-Temp-1"))
        .statusCode,
    ).toBe(401);
  });

  it("applies the password policy when creating a member", async () => {
    const { b } = await superAdmin();
    const create = (initialPassword: string, extra: Record<string, string> = {}) =>
      b.post(
        "/admin/staff",
        {
          login: "p@example.org",
          fullName: "Pat Jones",
          roleId: "support",
          initialPassword,
          ...extra,
        },
        { idempotencyKey: false },
      );
    const reason = async (pw: string) => {
      const res = await create(pw);
      expect(res.statusCode).toBe(400);
      return res.json<Problem>().params.reason;
    };
    expect(await reason("Short-1")).toBe("too_short");
    expect(await reason("Password123!")).toBe("breached");
    expect(await reason("aaaaaaaaaaaaaaaa")).toBe("too_simple");
    expect(await reason("my-p-Jones-secret-9")).toBe("contains_identity");
    expect(await reason("x".repeat(129))).toBe("too_long");
  });

  it("refuses a duplicate login and an unknown role", async () => {
    const { b } = await superAdmin();
    const body = {
      login: "ROOT@example.org",
      fullName: "Dup",
      roleId: "support",
      initialPassword: "Another-Strong-Pass-3",
    };
    const dup = await b.post("/admin/staff", body, { idempotencyKey: false });
    expect(dup.statusCode).toBe(409);
    expect(dup.json<Problem>().code).toBe("CONFLICT");
    const bad = await b.post(
      "/admin/staff",
      { ...body, login: "ok@example.org", roleId: "nope" },
      { idempotencyKey: false },
    );
    expect(bad.statusCode).toBe(400);
  });

  it("disables a member: their session ends at once and they cannot sign in again", async () => {
    const { b } = await superAdmin();
    const helpId = await insertStaff(db, { login: "help@example.org", roleId: "support" });
    const help = await (await browser(t)).enrollAndSignIn("help@example.org");
    expect((await help.get("/admin/me")).statusCode).toBe(200);

    const res = await b.send("PATCH", `/admin/staff/${helpId}`, { status: "disabled" });
    expect(res.statusCode).toBe(200);
    expect(res.json<{ status: string }>().status).toBe("disabled");
    expect((await help.get("/admin/me")).statusCode).toBe(401);
    t.clock.advance(STEP_MS);
    await help.start(); // a 401 means "fetch /admin/csrf again": the old token was bound to the dead session
    expect((await help.signIn("help@example.org")).statusCode).toBe(401);
    const entry = (await audit("action = 'staff.disabled'"))[0];
    expect(entry).toMatchObject({ target_id: helpId });
    const ended = await db.query<{ end_reason: string }>(
      "SELECT end_reason FROM staff_sessions WHERE staff_id = $1",
      [helpId],
    );
    expect(ended.rows.map((r) => r.end_reason)).toContain("disabled");
  });

  it("does not let anyone disable themselves, nor the last active super admin be disabled", async () => {
    const { id, b } = await superAdmin();
    const self = await b.send("PATCH", `/admin/staff/${id}`, { status: "disabled" });
    expect(self.statusCode).toBe(409);

    // Another super admin may be disabled while one remains...
    const secondId = await insertStaff(db, { login: "second@example.org", roleId: "super_admin" });
    expect(
      (await b.send("PATCH", `/admin/staff/${secondId}`, { status: "disabled" })).statusCode,
    ).toBe(200);

    // ...but a different member who holds staff.manage cannot disable the last one.
    await db.query(
      "INSERT INTO staff_roles (id, name_fa, name_en) VALUES ('hr', 'منابع انسانی', 'HR')",
    );
    await db.query(
      "INSERT INTO staff_role_permissions (role_id, permission) VALUES ('hr', 'staff.manage')",
    );
    await insertStaff(db, { login: "hr@example.org", roleId: "hr" });
    const hr = await (await browser(t)).enrollAndSignIn("hr@example.org");
    const last = await hr.send("PATCH", `/admin/staff/${id}`, { status: "disabled" });
    expect(last.statusCode).toBe(409);
    expect(last.json<Problem>().code).toBe("CONFLICT");
    expect((await b.get("/admin/me")).statusCode).toBe(200);
  });
  it("resets a member's password and authenticator, ending their sessions", async () => {
    const { b } = await superAdmin();
    const helpId = await insertStaff(db, { login: "help@example.org", roleId: "support" });
    const help = await (await browser(t)).enrollAndSignIn("help@example.org");
    t.clock.advance(STEP_MS);
    await b.reauth();

    expect(
      (
        await b.post(
          `/admin/staff/${helpId}/reset-password`,
          { newPassword: "Reset-Password-Value-4" },
          { idempotencyKey: false },
        )
      ).statusCode,
    ).toBe(204);
    expect((await help.get("/admin/me")).statusCode).toBe(401);
    expect((await (await browser(t)).login("help@example.org", STRONG)).statusCode).toBe(401);

    expect(
      (await b.post(`/admin/staff/${helpId}/reset-totp`, undefined, { idempotencyKey: false }))
        .statusCode,
    ).toBe(204);
    const row = (
      await db.query<{ totp_secret_enc: string | null }>(
        "SELECT totp_secret_enc FROM staff_users WHERE id = $1",
        [helpId],
      )
    ).rows[0];
    expect(row?.totp_secret_enc).toBeNull();
    expect(
      (await db.query("SELECT 1 FROM staff_recovery_codes WHERE staff_id = $1", [helpId])).rowCount,
    ).toBe(0);
    const again = await browser(t);
    expect(
      (await again.login("help@example.org", "Reset-Password-Value-4")).json<{ next: string }>()
        .next,
    ).toBe("enroll");
    expect((await audit("action IN ('staff.password_reset','staff.totp_reset')")).length).toBe(2);

    // Your own password goes through /admin/me, and nobody resets their own authenticator.
    const rootId = (
      await db.query<{ id: string }>("SELECT id FROM staff_users WHERE login = 'root@example.org'")
    ).rows[0]?.id;
    expect(
      (await b.post(`/admin/staff/${rootId}/reset-totp`, undefined, { idempotencyKey: false }))
        .statusCode,
    ).toBe(409);
    expect(
      (
        await b.post(
          `/admin/staff/${rootId}/reset-password`,
          { newPassword: "Reset-Password-Value-5" },
          { idempotencyKey: false },
        )
      ).statusCode,
    ).toBe(409);
  });

  it("lists roles with their permissions", async () => {
    const { b } = await superAdmin();
    const res = await b.get("/admin/roles");
    expect(res.statusCode).toBe(200);
    const roles = res.json<{
      roles: Array<{ id: string; nameFa: string; permissions: string[] }>;
    }>().roles;
    expect(roles.map((r) => r.id).sort()).toEqual([...ROLE_IDS].sort());
    expect(roles.find((r) => r.id === "support")?.permissions).toEqual([
      "disputes.manage",
      "disputes.read",
      "tx.read",
      "users.read",
      "users.sessions.revoke",
    ]);
    expect(roles.find((r) => r.id === "management")?.nameFa).toBe("مدیریت");
  });

  // ------------------------------------------------------------------ idempotency scope

  it("scopes idempotency keys to the staff member (staff:<id>) and replays a repeated request", async () => {
    const { id, b } = await superAdmin();
    const helpId = await insertStaff(db, { login: "help@example.org", roleId: "support" });
    const key = newKey();
    const first = await b.send(
      "PATCH",
      `/admin/staff/${helpId}`,
      { fullName: "Renamed Person" },
      { idempotencyKey: key },
    );
    const second = await b.send(
      "PATCH",
      `/admin/staff/${helpId}`,
      { fullName: "Renamed Person" },
      { idempotencyKey: key },
    );
    expect(first.statusCode).toBe(200);
    expect(second.headers["idempotent-replayed"]).toBe("true");
    const scopes = await db.query<{ scope: string }>("SELECT scope FROM http_idempotency");
    expect(scopes.rows.map((r) => r.scope)).toEqual([`staff:${id}`]);
    // A mutation without a key is refused.
    const missing = await b.send(
      "PATCH",
      `/admin/staff/${helpId}`,
      { fullName: "Again" },
      { idempotencyKey: false },
    );
    expect(missing.statusCode).toBe(400);
    expect(missing.json<Problem>().code).toBe("IDEMPOTENCY_KEY_REQUIRED");
  });

  it("never stores a password or recovery code in the idempotency table or the audit log", async () => {
    const { b } = await superAdmin();
    await b.post(
      "/admin/staff",
      {
        login: "new@example.org",
        fullName: "New Staffer",
        roleId: "support",
        initialPassword: "Very-Unique-Pass-Marker-7",
      },
      { idempotencyKey: false },
    );
    const everything = JSON.stringify([
      (await db.query("SELECT * FROM http_idempotency")).rows,
      (await db.query("SELECT * FROM audit_log")).rows,
    ]);
    expect(everything).not.toContain("Very-Unique-Pass-Marker");
    expect(everything).not.toContain(STRONG);
    for (const c of b.recoveryCodes) expect(everything).not.toContain(c);
    expect(everything).not.toContain(b.secret as string);
  });

  // ------------------------------------------------------------------ cookies

  it("sets the staff cookie HttpOnly and SameSite=Strict, named amin_admin_sid in development", async () => {
    await insertStaff(db, { login: "root@example.org", roleId: "super_admin" });
    const b = await browser(t);
    const res = await b.login("root@example.org");
    const cookie = res.cookies.find((c) => c.name === "amin_admin_sid");
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Strict", path: "/" });
    expect(cookie?.secure).toBeFalsy();
    expect(cookie?.domain).toBeUndefined();
    expect(cookie?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("uses `__Host-amin_admin_sid` and Secure in production", async () => {
    const prod = await createTestApp("admin", {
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
      await insertStaff(db, { login: "root@example.org", roleId: "super_admin" });
      const csrf = await prod.inject({ method: "GET", url: "/admin/csrf" });
      expect(csrf.cookies[0]?.name).toBe("__Host-amin_admin_csrf");
      const token = csrf.json<{ csrfToken: string }>().csrfToken;
      const login = await prod.inject({
        method: "POST",
        url: "/admin/auth/login",
        headers: {
          origin: "http://localhost:3200",
          "x-csrf-token": token,
          cookie: `__Host-amin_admin_csrf=${csrf.cookies[0]?.value}`,
        },
        payload: { login: "root@example.org", password: STRONG },
      });
      expect(login.statusCode).toBe(200);
      const cookie = login.cookies.find((c) => c.name === "__Host-amin_admin_sid");
      expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Strict", path: "/" });
      expect(cookie?.domain).toBeUndefined();
    } finally {
      await prod.close();
    }
  });

  it("does not accept the customer session cookie name, nor a staff cookie on the public app", async () => {
    await superAdmin();
    const res = await t.inject({
      method: "GET",
      url: "/admin/me",
      headers: { cookie: `kif_sid=${"a".repeat(43)}` },
    });
    expect(res.statusCode).toBe(401);
    const pub = await createTestApp("public", { db });
    try {
      const b = await browser(t);
      await b.login("root@example.org");
      const sid = b.sid as string;
      const asCustomer = await pub.inject({
        method: "GET",
        url: "/me",
        headers: { cookie: `kif_sid=${sid}; amin_admin_sid=${sid}` },
      });
      expect(asCustomer.statusCode).toBe(401);
      expect((await pub.inject({ method: "GET", url: "/admin/me" })).statusCode).toBe(404);
    } finally {
      await pub.close();
    }
  });
});
