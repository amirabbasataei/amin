import { Pool } from "pg";
import { ibanFromBban } from "../src/banking/iban";
import { nationalIdCheckDigit } from "../src/kyc/national-id";
import { LedgerService } from "../src/ledger/ledger.service";
import { MemoryKv } from "../src/platform/kv/kv";
import { FakeClock } from "../src/platform/clock/clock";
import { listRoutes } from "../src/platform/openapi/routes";
import { seedReference } from "../src/reference/seed-reference";
import { REQUIRE_PERMISSION_META } from "../src/staff/staff.decorators";
import { AdminBrowser, browser, insertStaff, type Problem } from "./admin.e2e";
import {
  cookieOf,
  createTestApp,
  newKey,
  signIn,
  testDatabaseUrl,
  TransactionalDb,
  type SignedIn,
  type TestApp,
} from "./app.e2e";
import { resetTestSchema } from "./db";

const dbUrl = testDatabaseUrl();
const withDb = dbUrl ? describe : describe.skip;

const PHONE = "09121234567";
const E164 = "+989121234567";
const OTHER_PHONE = "09351112233";
const NID = `123456789${nationalIdCheckDigit("123456789")}`;
const IBAN = ibanFromBban("0540105180021273113001"); // ends in 1: the fake bank says it is the customer's
const REASON = "تماس تلفنی مشتری، پیگیری برداشت";

interface ListBody {
  items: {
    id: string;
    phoneMasked: string;
    nameMasked: string | null;
    kycLevel: number;
  }[];
  nextCursor: string | null;
  searchedAs: string[] | null;
}
interface DetailBody {
  profile: { id: string; phoneMasked: string; nameMasked: string | null; kycLevel: number };
  identity: {
    verifiedAt: string | null;
    nationalIdMasked: string | null;
    limits: { dailyTxMinor: string; usedTodayTxMinor: string };
    cases: { level: number; status: string }[];
  };
  wallet: {
    totals: { totalMinor: string };
    pockets: { id: string; code: string | null }[];
    holdings: { assetId: string; state: string; amountMinor: string }[];
    assets: { id: string }[];
  };
  bankAccounts: { id: string; ibanMasked: string; ownerNameMasked: string | null }[];
  sessions: { id: string }[];
  passkeys: unknown[];
  transactions: { items: { ref: string }[] } | null;
  disputes: { id: string }[] | null;
  activity: { action: string; actorKind: string; details: Record<string, unknown> | null }[] | null;
}
interface DisputeBody {
  dispute: {
    id: string;
    caseNo: string;
    status: string;
    assignee: { id: string } | null;
    transactionRef: string | null;
    userPhoneMasked: string;
    closedAt: string | null;
  };
  events: {
    kind: string;
    visibility: string;
    body: string | null;
    toStatus: string | null;
    actorName: string | null;
  }[];
  transitions: { to: string; noteRequired: boolean }[];
}

describe("support routes (no database needed)", () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp("admin");
  });
  afterAll(() => t.close());

  const support = () =>
    listRoutes(t.app).filter((r) => /^\/admin\/(users|transactions|disputes)/.test(r.path));

  it("puts every route behind a permission, and every reveal and forced logout behind its own", () => {
    const rules = Object.fromEntries(
      support().map((r) => [`${r.method} ${r.path}`, r.meta(REQUIRE_PERMISSION_META)]),
    );
    expect(rules).toEqual({
      "GET /admin/disputes": ["disputes.read"],
      "POST /admin/disputes": ["disputes.manage"],
      "GET /admin/disputes/assignees": ["disputes.manage"],
      "GET /admin/disputes/{id}": ["disputes.read"],
      "PUT /admin/disputes/{id}/assignee": ["disputes.manage"],
      "POST /admin/disputes/{id}/notes": ["disputes.manage"],
      "POST /admin/disputes/{id}/status": ["disputes.manage"],
      "GET /admin/transactions/{ref}": ["tx.read"],
      "GET /admin/users": ["users.read"],
      "GET /admin/users/{id}": ["users.read"],
      "POST /admin/users/{id}/reveal": ["users.read", "users.pii.reveal"],
      "DELETE /admin/users/{id}/sessions": ["users.read", "users.sessions.revoke"],
      "GET /admin/users/{id}/sessions": ["users.read"],
      "DELETE /admin/users/{id}/sessions/{sessionId}": ["users.read", "users.sessions.revoke"],
      "GET /admin/users/{id}/transactions": ["users.read", "tx.read"],
    });
  });

  it("never stores a revealed value for replay", () => {
    const reveal = support().find((r) => r.path === "/admin/users/{id}/reveal");
    expect(reveal?.mutation).toBe(false);
    expect(reveal?.noIdempotencyReason).toBeTruthy();
  });

  it("exists only on the admin listener", async () => {
    const pub = await createTestApp("public");
    try {
      expect(listRoutes(pub.app).filter((r) => r.path.startsWith("/admin"))).toEqual([]);
    } finally {
      await pub.close();
    }
    // ...and the admin listener carries no customer route.
    expect(listRoutes(t.app).filter((r) => !r.path.startsWith("/admin"))).toEqual([]);
  });
});

withDb("support and users (postgres)", () => {
  let db: TransactionalDb;
  /** The customer listener and the staff listener, sharing one database, clock and session store. */
  let pub: TestApp;
  let t: TestApp;
  let ledger: LedgerService;

  beforeAll(async () => {
    await resetTestSchema(dbUrl as string);
    const pool = new Pool({ connectionString: dbUrl });
    try {
      await seedReference(pool);
    } finally {
      await pool.end();
    }
  });
  beforeEach(async () => {
    db = new TransactionalDb(dbUrl as string);
    await db.begin();
    const clock = new FakeClock("2026-06-01T08:00:00.000Z");
    const kv = new MemoryKv(clock);
    pub = await createTestApp("public", { db, clock, kv });
    t = await createTestApp("admin", { db, clock, kv });
    ledger = new LedgerService(db);
  });
  afterEach(async () => {
    await t.close();
    await pub.close();
    await db.rollback();
  });

  // ---------------------------------------------------------------- fixtures

  const customerPost = (s: SignedIn, url: string, payload: object) =>
    pub.inject({
      method: "POST",
      url,
      headers: { ...s.headers, "idempotency-key": newKey() },
      payload,
    });

  /** A customer at KYC level 1 with a bank account and some rial in the main pocket. */
  async function customer(phone = PHONE) {
    const s = await signIn(pub, phone);
    const identity = await customerPost(s, "/kyc/identity", {
      nationalId: NID,
      birthDate: { year: 1370, month: 5, day: 17 },
    });
    expect(identity.statusCode).toBe(200);
    const bank = await customerPost(s, "/bank-accounts", { iban: IBAN });
    expect(bank.statusCode).toBe(201);
    const posted = await fund(s.user.id, 5_000_000n);
    return { s, id: s.user.id, bankId: bank.json<{ id: string }>().id, ...posted };
  }

  async function accountOf(userId: string, code = "main", state: "free" | "blocked" = "free") {
    const pocket = await db.query<{ id: string }>(
      `SELECT p.id FROM pockets p JOIN owners o ON o.id = p.owner_id
        WHERE o.kind = 'user' AND o.ref_id = $1 AND p.code = $2`,
      [userId, code],
    );
    return ledger.getOrCreateAccount({
      pocketId: pocket.rows[0]?.id ?? "",
      assetId: "rial",
      state,
    });
  }

  async function fund(userId: string, amount: bigint, key: string = newKey()) {
    const to = await accountOf(userId);
    const from = await db.query<{ id: string }>(
      `SELECT a.id FROM accounts a JOIN pockets p ON p.id = a.pocket_id
        WHERE p.code = 'suspense' AND a.asset_id = 'rial' AND a.state = 'free'`,
    );
    const posted = await ledger.post({
      idempotencyKey: key,
      type: "test_funding",
      meta: { note: "fixture", iban: IBAN },
      entries: [
        { accountId: from.rows[0]?.id ?? "", amount: -amount },
        { accountId: to, amount },
      ],
    });
    const ref = await db.query<{ ref: string }>(
      "SELECT ref FROM ledger_transactions WHERE id = $1",
      [posted.transactionId],
    );
    return { transactionId: posted.transactionId, ref: ref.rows[0]?.ref ?? "" };
  }

  async function staff(roleId: string, login = `${roleId}@example.org`, fullName = "Test Person") {
    const id = await insertStaff(db, { login, roleId, fullName });
    const b = await (await browser(t)).enrollAndSignIn(login);
    return { id, b };
  }

  const audit = async (action: string) =>
    (
      await db.query<{
        actor_kind: string;
        actor_id: string;
        target_kind: string;
        target_id: string;
        after: Record<string, unknown>;
      }>("SELECT * FROM audit_log WHERE action = $1 ORDER BY seq", [action])
    ).rows;

  const search = (b: AdminBrowser, q: string) => b.get(`/admin/users?q=${encodeURIComponent(q)}`);
  const del = (b: AdminBrowser, url: string, payload: unknown, key?: string) =>
    b.send("DELETE", url, payload, key ? { idempotencyKey: key } : {});
  const reveal = (b: AdminBrowser, userId: string, payload: object) =>
    b.post(`/admin/users/${userId}/reveal`, payload, { idempotencyKey: false });

  // ---------------------------------------------------------------- finding a customer

  it("lets support find a customer by phone, national ID, id or transaction reference", async () => {
    const c = await customer();
    await signIn(pub, OTHER_PHONE);
    const { b } = await staff("support");

    for (const [q, kind] of [
      [PHONE, "phone"],
      ["۰۹۱۲۱۲۳۴۵۶۷", "phone"],
      [NID, "nationalId"],
      [c.id, "userId"],
      [c.ref, "transactionRef"],
      [c.ref.toLowerCase().replace("-", " "), "transactionRef"],
    ] as const) {
      const res = await search(b, q);
      expect({ q, status: res.statusCode }).toEqual({ q, status: 200 });
      const body = res.json<ListBody>();
      expect(body.items.map((i) => i.id)).toEqual([c.id]);
      expect(body.searchedAs).toContain(kind);
    }

    const nothing = (await search(b, "09330000000")).json<ListBody>();
    expect(nothing).toMatchObject({ items: [], searchedAs: ["phone"] });
    const unread = (await search(b, "علی")).json<ListBody>();
    expect(unread).toMatchObject({ items: [], searchedAs: [] });
  });

  it("shows only masked personal data, in the list and in the user view", async () => {
    const c = await customer();
    const { b } = await staff("support");

    const list = await search(b, PHONE);
    expect(list.json<ListBody>().items[0]).toMatchObject({
      phoneMasked: "0912•••4567",
      kycLevel: 1,
    });
    expect(list.headers["cache-control"]).toBe("no-store");

    const res = await b.get(`/admin/users/${c.id}`);
    expect(res.statusCode).toBe(200);
    const view = res.json<DetailBody>();
    expect(view.profile.phoneMasked).toBe("0912•••4567");
    expect(view.profile.nameMasked).toMatch(/•••$/);
    expect(view.identity.verifiedAt).toBeTruthy();
    expect(view.identity.nationalIdMasked).toBe(`••••••${NID.slice(-4)}`);
    expect(view.identity.limits).toMatchObject({ dailyTxMinor: "50000000", usedTodayTxMinor: "0" });
    expect(view.identity.cases).toMatchObject([{ level: 1, status: "approved" }]);
    expect(view.wallet.totals.totalMinor).toBe("5000000");
    expect(view.wallet.holdings).toMatchObject([{ assetId: "rial", state: "free" }]);
    expect(view.wallet.pockets.some((p) => p.code === "main")).toBe(true);
    expect(view.bankAccounts).toMatchObject([{ ibanMasked: `IR•• •••• … ${IBAN.slice(-5)}` }]);
    expect(view.sessions).toHaveLength(1);
    expect(view.transactions?.items.map((i) => i.ref)).toEqual([c.ref]);
    expect(view.disputes).toEqual([]);
    expect(view.activity).toBeNull(); // support has no audit.read

    for (const body of [list.body, res.body]) {
      expect(body).not.toContain(E164);
      expect(body).not.toContain(PHONE);
      expect(body).not.toContain(NID);
      expect(body).not.toContain(IBAN);
      expect(body).not.toContain("national_id");
    }
  });

  it("records whose record was read", async () => {
    const c = await customer();
    const { b, id } = await staff("support");
    await b.get(`/admin/users/${c.id}`);
    const rows = await audit("admin.request");
    const read = rows.find((r) => r.target_id === "GET /admin/users/:id");
    expect(read).toMatchObject({ actor_id: id, after: { outcome: "ok", params: { id: c.id } } });
    // The search term is personal data: it is not recorded.
    await search(b, PHONE);
    expect(JSON.stringify(await audit("admin.request"))).not.toContain("9121234567");
  });

  it("decides the sections of the user view from the member's permissions", async () => {
    const c = await customer();
    const compliance = (await staff("compliance")).b;
    const view = (await compliance.get(`/admin/users/${c.id}`)).json<DetailBody>();
    expect(view.transactions).toBeNull();
    expect(view.disputes).toBeNull();
    expect(view.activity?.map((a) => a.action)).toEqual(
      expect.arrayContaining(["user.created", "auth.login", "kyc.identity_verified"]),
    );
    // Without tx.read a reference is no way in either.
    const byRef = await search(compliance, c.ref);
    expect(byRef.statusCode).toBe(403);
    expect(byRef.json<Problem>()).toMatchObject({
      code: "FORBIDDEN",
      params: { permission: "tx.read" },
    });
    expect((await compliance.get(`/admin/users/${c.id}/transactions`)).statusCode).toBe(403);

    const finance = (await staff("finance_maker")).b;
    expect((await finance.get(`/admin/users/${c.id}`)).statusCode).toBe(403);
    expect((await search(finance, PHONE)).statusCode).toBe(403);
    expect((await finance.get(`/admin/transactions/${c.ref}`)).statusCode).toBe(200);
  });

  it("pages the newest customers and a customer's transactions", async () => {
    const c = await customer();
    const other = await signIn(pub, OTHER_PHONE);
    // Inside one test transaction the database's now() stands still: put the second customer later by hand.
    await db.query("UPDATE users SET created_at = created_at + interval '1 second' WHERE id = $1", [
      other.user.id,
    ]);
    const more = [await fund(c.id, 1n), await fund(c.id, 2n)];
    const { b } = await staff("support");

    const first = (await b.get("/admin/users?limit=1")).json<ListBody>();
    expect(first.items.map((i) => i.id)).toEqual([other.user.id]);
    expect(first.searchedAs).toBeNull();
    const second = (
      await b.get(`/admin/users?limit=1&cursor=${first.nextCursor}`)
    ).json<ListBody>();
    expect(second.items.map((i) => i.id)).toEqual([c.id]);
    expect(second.nextCursor).toBeNull();
    expect((await b.get("/admin/users?cursor=nonsense")).statusCode).toBe(400);

    type Page = { items: { ref: string }[]; nextCursor: string | null };
    const page = (await b.get(`/admin/users/${c.id}/transactions?limit=2`)).json<Page>();
    expect(page.items).toHaveLength(2);
    const rest = (
      await b.get(`/admin/users/${c.id}/transactions?limit=2&cursor=${page.nextCursor}`)
    ).json<Page>();
    expect(rest.nextCursor).toBeNull();
    // Every posting once, none twice, although all three share one timestamp here.
    expect([...page.items, ...rest.items].map((i) => i.ref).sort()).toEqual(
      [c.ref, ...more.map((m) => m.ref)].sort(),
    );
  });

  it("answers 404 for a customer that does not exist and 400 for a malformed id", async () => {
    const { b } = await staff("support");
    const missing = "00000000-0000-4000-8000-0000000000aa";
    expect((await b.get(`/admin/users/${missing}`)).statusCode).toBe(404);
    expect((await b.get(`/admin/users/${missing}/sessions`)).statusCode).toBe(404);
    expect((await b.get("/admin/users/not-a-uuid")).statusCode).toBe(400);
  });

  // ---------------------------------------------------------------- reveals

  it("reveals a field only with a reason, and writes who, whose and why to the audit log", async () => {
    const c = await customer();
    const { b, id } = await staff("compliance");

    for (const payload of [{ field: "phone" }, { field: "phone", reason: "ab" }]) {
      const refused = await reveal(b, c.id, payload);
      expect(refused.statusCode).toBe(400);
      expect(refused.json<Problem>().code).toBe("VALIDATION");
    }
    expect(await audit("pii.reveal")).toEqual([]);

    const expected = [
      [{ field: "phone" }, PHONE],
      [{ field: "nationalId" }, NID],
      [{ field: "iban", bankAccountId: c.bankId }, IBAN],
    ] as const;
    for (const [what, value] of expected) {
      const res = await reveal(b, c.id, { ...what, reason: REASON });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ field: what.field, value });
      expect(res.headers["cache-control"]).toBe("no-store");
    }
    const name = await reveal(b, c.id, { field: "fullName", reason: REASON });
    expect(name.json<{ value: string }>().value).not.toContain("•");

    const rows = await audit("pii.reveal");
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({
      actor_kind: "staff",
      actor_id: id,
      target_kind: "user",
      target_id: c.id,
      after: { field: "phone", reason: REASON },
    });
    expect(rows[2]?.after).toMatchObject({ field: "iban", bankAccountId: c.bankId });
    // What was shown is in no audit row and in no stored response.
    const stored = await db.query(
      `SELECT 1 FROM audit_log WHERE actor_kind = 'staff'
          AND (coalesce(after::text,'') || coalesce(before::text,'')) ~ $1
       UNION ALL SELECT 1 FROM http_idempotency WHERE scope LIKE 'staff:%' AND response_body::text ~ $1`,
      [`9121234567|${NID}|${IBAN}`],
    );
    expect(stored.rowCount).toBe(0);
    // The customer's activity tab shows the reveal.
    const view = (await b.get(`/admin/users/${c.id}`)).json<DetailBody>();
    expect(view.activity?.filter((a) => a.action === "pii.reveal")).toHaveLength(4);
  });

  it("lets support and the auditor view but never reveal", async () => {
    const c = await customer();
    for (const role of ["support", "auditor"]) {
      const { b, id } = await staff(role);
      expect((await b.get(`/admin/users/${c.id}`)).statusCode).toBe(200);
      const res = await reveal(b, c.id, { field: "phone", reason: REASON });
      expect(res.statusCode).toBe(403);
      expect(res.json<Problem>()).toMatchObject({
        code: "FORBIDDEN",
        params: { permission: "users.pii.reveal" },
      });
      expect(res.body).not.toContain("9121234567");
      const denied = (await audit("admin.denied")).filter((r) => r.actor_id === id);
      expect(denied.at(-1)?.after).toMatchObject({ permission: "users.pii.reveal" });
    }
    expect(await audit("pii.reveal")).toEqual([]);
  });

  it("refuses to reveal what is not this customer's, and needs a CSRF token", async () => {
    const c = await customer();
    const other = await signIn(pub, OTHER_PHONE);
    const { b } = await staff("compliance");

    const foreign = await reveal(b, other.user.id, {
      field: "iban",
      bankAccountId: c.bankId,
      reason: REASON,
    });
    expect(foreign.statusCode).toBe(404);
    expect(foreign.body).not.toContain(IBAN);
    const unverified = await reveal(b, other.user.id, { field: "nationalId", reason: REASON });
    expect(unverified.statusCode).toBe(404);

    b.csrfToken = "forged";
    const forged = await reveal(b, c.id, { field: "phone", reason: REASON });
    expect(forged.statusCode).toBe(403);
    expect(forged.json<Problem>().code).toBe("CSRF_INVALID");
    expect(await audit("pii.reveal")).toEqual([]);
  });

  it("is closed to a signed-out browser and to a customer's session", async () => {
    const c = await customer();
    const anonymous = await browser(t);
    expect((await anonymous.get(`/admin/users/${c.id}`)).statusCode).toBe(401);
    const asCustomer = await t.inject({
      method: "GET",
      url: `/admin/users/${c.id}`,
      headers: cookieOf(c.s),
    });
    expect(asCustomer.statusCode).toBe(401);
  });

  // ---------------------------------------------------------------- forced logout

  const customerMe = async (s: SignedIn) =>
    (await pub.inject({ method: "GET", url: "/me", headers: cookieOf(s) })).statusCode;

  it("forces a customer out of one session or all of them, audited, and replays safely", async () => {
    const c = await customer();
    pub.clock.advance(61_000);
    const second = await signIn(pub, PHONE);
    const { b, id } = await staff("support");

    const listed = (await b.get(`/admin/users/${c.id}/sessions`)).json<{
      sessions: { id: string; createdAt: string }[];
    }>().sessions;
    expect(listed).toHaveLength(2);
    expect(JSON.stringify(listed)).not.toContain(second.sid);

    const noReason = await del(b, `/admin/users/${c.id}/sessions`, {});
    expect(noReason.statusCode).toBe(400);
    expect(await customerMe(c.s)).toBe(200);

    // The newest first: the second sign-in.
    const one = await del(b, `/admin/users/${c.id}/sessions/${listed[0]?.id}`, { reason: REASON });
    expect(one.statusCode).toBe(200);
    expect(one.json()).toEqual({ revoked: 1 });
    expect(await customerMe(second)).toBe(401);
    expect(await customerMe(c.s)).toBe(200);
    const again = await del(b, `/admin/users/${c.id}/sessions/${listed[0]?.id}`, {
      reason: REASON,
    });
    expect(again.statusCode).toBe(404);

    const key = newKey();
    const all = await del(b, `/admin/users/${c.id}/sessions`, { reason: REASON }, key);
    expect(all.json()).toEqual({ revoked: 1 });
    expect(await customerMe(c.s)).toBe(401);
    const replay = await del(b, `/admin/users/${c.id}/sessions`, { reason: REASON }, key);
    expect(replay.headers["idempotent-replayed"]).toBe("true");
    expect(replay.json()).toEqual({ revoked: 1 });
    const reused = await del(b, `/admin/users/${c.id}/sessions`, { reason: "another reason" }, key);
    expect(reused.statusCode).toBe(409);

    const rows = await audit("user.sessions_revoked");
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({
      actor_id: id,
      target_id: c.id,
      after: { reason: REASON, count: 1 },
    });
    // A forced logout is not a suspension.
    pub.clock.advance(61_000);
    expect(await customerMe(await signIn(pub, PHONE))).toBe(200);
  });

  it("keeps a forced logout away from read-only roles and from another customer's session", async () => {
    const c = await customer();
    const other = await signIn(pub, OTHER_PHONE);
    const auditor = (await staff("auditor")).b;
    const refused = await del(auditor, `/admin/users/${c.id}/sessions`, { reason: REASON });
    expect(refused.statusCode).toBe(403);
    expect(refused.json<Problem>().params).toMatchObject({ permission: "users.sessions.revoke" });

    const { b } = await staff("support");
    const mine = (await b.get(`/admin/users/${c.id}/sessions`)).json<{
      sessions: { id: string }[];
    }>().sessions[0];
    // The IDOR case: a real session id under the wrong customer.
    const wrong = await del(b, `/admin/users/${other.user.id}/sessions/${mine?.id}`, {
      reason: REASON,
    });
    expect(wrong.statusCode).toBe(404);
    expect(await customerMe(c.s)).toBe(200);
    expect(await customerMe(other)).toBe(200);
  });

  // ---------------------------------------------------------------- transactions

  it("shows both sides of a transaction, read-only, with sensitive metadata masked", async () => {
    const c = await customer();
    const { b } = await staff("support");
    const res = await b.get(`/admin/transactions/${c.ref.toLowerCase()}`);
    expect(res.statusCode).toBe(200);
    const body = res.json<{
      ref: string;
      meta: Record<string, unknown>;
      operation: unknown;
      entries: { ownerKind: string; userId: string | null; amountMinor: string }[];
    }>();
    expect(body.ref).toBe(c.ref);
    expect(body.operation).toBeNull();
    expect(body.entries.map((e) => [e.ownerKind, e.userId, e.amountMinor])).toEqual([
      ["system", null, "-5000000"],
      ["user", c.id, "5000000"],
    ]);
    expect(body.entries.reduce((sum, e) => sum + BigInt(e.amountMinor), 0n)).toBe(0n);
    expect(body.meta).toEqual({ note: "fixture", iban: "[redacted]" });
    expect(res.body).not.toContain(IBAN);

    expect((await b.get("/admin/transactions/KF-ZZZZZZZZZZ")).statusCode).toBe(404);
    expect((await b.get("/admin/transactions/nonsense")).statusCode).toBe(404);
    // Read-only: there is no way to post, change or reverse from here.
    expect((await b.post(`/admin/transactions/${c.ref}`, {})).statusCode).toBe(404);
  });

  it("shows the operation behind a posting, its other postings and its reversal", async () => {
    const c = await customer();
    const owner = await db.query<{ id: string }>(
      "SELECT id FROM owners WHERE kind = 'user' AND ref_id = $1",
      [c.id],
    );
    const op = await db.query<{ id: string }>(
      `INSERT INTO operations (owner_id, type, status, idempotency_key, request, result, amount_rial_minor)
       VALUES ($1, 'withdraw', 'pending', $2, $3, $4, '1000') RETURNING id`,
      [
        owner.rows[0]?.id,
        newKey(),
        JSON.stringify({ amount: "1000", iban: IBAN }),
        JSON.stringify({ providerRef: "BANK-42" }),
      ],
    );
    const opId = op.rows[0]?.id ?? "";
    const hold = await fund(c.id, 1000n, `op:${opId}:hold`);
    const settle = await fund(c.id, 1n, `op:${opId}:settle`);
    const undone = await ledger.reverse(hold.transactionId, newKey());
    const undoneRef = (
      await db.query<{ ref: string }>("SELECT ref FROM ledger_transactions WHERE id = $1", [
        undone.transactionId,
      ])
    ).rows[0]?.ref;

    const { b } = await staff("support");
    const body = (await b.get(`/admin/transactions/${hold.ref}`)).json<{
      operation: { id: string; type: string; request: object; result: object };
      related: { ref: string }[];
      reversedBy: { ref: string } | null;
      reverses: null;
    }>();
    expect(body.operation).toMatchObject({
      id: opId,
      type: "withdraw",
      request: { amount: "1000", iban: "[redacted]" },
      result: { providerRef: "BANK-42" },
    });
    expect(body.related.map((r) => r.ref)).toEqual([settle.ref]);
    expect(body.reversedBy?.ref).toBe(undoneRef);
    const back = (await b.get(`/admin/transactions/${undoneRef}`)).json<{
      reverses: { ref: string };
    }>();
    expect(back.reverses.ref).toBe(hold.ref);
  });

  // ---------------------------------------------------------------- disputes

  const openCase = (b: AdminBrowser, userId: string, extra: object = {}, key?: string) =>
    b.post(
      "/admin/disputes",
      { userId, category: "transaction", subject: "برداشت ناموفق", ...extra },
      key ? { idempotencyKey: key } : {},
    );

  it("opens a case, assigns it, and walks it through the workflow with a history", async () => {
    const c = await customer();
    const { b, id } = await staff("support", "s1@example.org", "پشتیبان اول");

    const key = newKey();
    const opened = await openCase(
      b,
      c.id,
      { transactionRef: c.ref.toLowerCase(), note: "مشتری تماس گرفت" },
      key,
    );
    expect(opened.statusCode).toBe(201);
    const first = opened.json<DisputeBody>();
    expect(first.dispute).toMatchObject({
      status: "open",
      transactionRef: c.ref,
      assignee: null,
      userPhoneMasked: "0912•••4567",
    });
    expect(first.events.map((e) => e.kind)).toEqual(["opened", "note"]);
    const replay = await openCase(
      b,
      c.id,
      { transactionRef: c.ref.toLowerCase(), note: "مشتری تماس گرفت" },
      key,
    );
    expect(replay.headers["idempotent-replayed"]).toBe("true");
    expect((await db.query("SELECT 1 FROM disputes")).rowCount).toBe(1);

    const caseId = first.dispute.id;
    const assignees = (await b.get("/admin/disputes/assignees")).json<{
      assignees: { id: string }[];
    }>();
    expect(assignees.assignees.map((a) => a.id)).toEqual([id]);
    const assigned = await b.send("PUT", `/admin/disputes/${caseId}/assignee`, { assigneeId: id });
    expect(assigned.json<DisputeBody>().dispute.assignee?.id).toBe(id);

    const move = (from: string, to: string, extra: object = {}) =>
      b.post(`/admin/disputes/${caseId}/status`, { from, to, ...extra });
    expect((await move("open", "in_progress")).statusCode).toBe(200);
    const stale = await move("open", "resolved", { note: "done" });
    expect(stale.statusCode).toBe(409);
    expect(stale.json<Problem>()).toMatchObject({
      code: "DISPUTE_STATE",
      params: { status: "in_progress" },
    });
    const noNote = await move("in_progress", "resolved");
    expect(noNote.statusCode).toBe(400);
    const resolved = await move("in_progress", "resolved", {
      note: "مبلغ بازگشت",
      visibility: "customer",
    });
    expect(resolved.statusCode).toBe(200);
    const closed = resolved.json<DisputeBody>();
    expect(closed.dispute.closedAt).toBeTruthy();
    expect(closed.transitions).toEqual([{ to: "in_progress", noteRequired: true }]);
    expect(closed.events.at(-1)).toMatchObject({
      kind: "status",
      toStatus: "resolved",
      visibility: "customer",
      actorName: "پشتیبان اول",
    });
    const assignClosed = await b.send("PUT", `/admin/disputes/${caseId}/assignee`, {
      assigneeId: null,
    });
    expect(assignClosed.statusCode).toBe(409);

    const reopened = await move("resolved", "in_progress", { note: "مشتری اعتراض کرد" });
    expect(reopened.json<DisputeBody>().dispute.closedAt).toBeNull();
    const noted = await b.post(`/admin/disputes/${caseId}/notes`, {
      body: "پیگیری از بانک",
      visibility: "internal",
    });
    expect(noted.statusCode).toBe(201);

    expect((await audit("dispute.status_changed")).map((r) => r.after)).toEqual([
      { status: "in_progress" },
      { status: "resolved" },
      { status: "in_progress" },
    ]);
    // Free text stays out of the audit log.
    const text = await db.query(
      "SELECT 1 FROM audit_log WHERE after::text ~ 'برداشت ناموفق|مشتری|بانک'",
    );
    expect(text.rowCount).toBe(0);

    const queue = async (query: string) =>
      (await b.get(`/admin/disputes${query}`)).json<{ items: { id: string }[] }>().items.length;
    expect(await queue("")).toBe(1);
    expect(await queue("?status=active&assignee=me")).toBe(1);
    expect(await queue("?status=resolved")).toBe(0);
    expect(await queue("?assignee=none")).toBe(0);
    const view = (await b.get(`/admin/users/${c.id}`)).json<DetailBody>();
    expect(view.disputes?.map((d) => d.id)).toEqual([caseId]);
    const tx = (await b.get(`/admin/transactions/${c.ref}`)).json<{ disputes: { id: string }[] }>();
    expect(tx.disputes.map((d) => d.id)).toEqual([caseId]);
  });

  it("refuses a case about someone else's transaction, a bad assignee and a bad body", async () => {
    const c = await customer();
    const other = await signIn(pub, OTHER_PHONE);
    const { b } = await staff("support");

    const foreign = await openCase(b, other.user.id, { transactionRef: c.ref });
    expect(foreign.statusCode).toBe(422);
    expect(foreign.json<Problem>().code).toBe("DISPUTE_TRANSACTION_UNKNOWN");
    expect((await openCase(b, "00000000-0000-4000-8000-0000000000aa")).statusCode).toBe(404);
    expect((await openCase(b, c.id, { subject: "x" })).statusCode).toBe(400);
    expect((await openCase(b, c.id, { category: "gossip" })).statusCode).toBe(400);
    expect((await db.query("SELECT 1 FROM disputes")).rowCount).toBe(0);

    const caseId = (await openCase(b, c.id)).json<DisputeBody>().dispute.id;
    const auditor = await staff("auditor");
    const bad = await b.send("PUT", `/admin/disputes/${caseId}/assignee`, {
      assigneeId: auditor.id,
    });
    expect(bad.statusCode).toBe(422);
    expect(bad.json<Problem>().code).toBe("DISPUTE_ASSIGNEE_INVALID");
    const missing = await b.post(`/admin/disputes/00000000-0000-4000-8000-0000000000ab/notes`, {
      body: "x",
      visibility: "internal",
    });
    expect(missing.statusCode).toBe(404);
  });

  it("lets the auditor follow cases without touching them", async () => {
    const c = await customer();
    const { b } = await staff("support");
    const caseId = (await openCase(b, c.id)).json<DisputeBody>().dispute.id;
    const auditor = (await staff("auditor")).b;

    expect((await auditor.get("/admin/disputes")).statusCode).toBe(200);
    expect((await auditor.get(`/admin/disputes/${caseId}`)).statusCode).toBe(200);
    expect((await openCase(auditor, c.id)).statusCode).toBe(403);
    expect(
      (await auditor.post(`/admin/disputes/${caseId}/status`, { from: "open", to: "in_progress" }))
        .statusCode,
    ).toBe(403);
    expect((await auditor.get("/admin/disputes/assignees")).statusCode).toBe(403);
    const compliance = (await staff("compliance")).b;
    expect((await compliance.get("/admin/disputes")).statusCode).toBe(403);
  });

  it("keeps the case history append-only in the database", async () => {
    const c = await customer();
    const { b } = await staff("support");
    await openCase(b, c.id);
    for (const sql of ["UPDATE dispute_events SET body = 'x'", "DELETE FROM dispute_events"]) {
      await db.query("SAVEPOINT probe");
      await expect(db.query(sql)).rejects.toThrow(/append-only/);
      await db.query("ROLLBACK TO SAVEPOINT probe");
    }
  });

  it("verifies the audit chain after all of this", async () => {
    const c = await customer();
    const { b } = await staff("compliance");
    await reveal(b, c.id, { field: "phone", reason: REASON });
    const { AuditService } = await import("../src/audit/audit.service");
    expect((await t.app.get(AuditService).verifyChain(db)).ok).toBe(true);
  });
});
