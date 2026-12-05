import { Pool } from "pg";
import { loadEnv } from "../src/config/env";
import { FakePaymentGateway } from "../src/integrations/psp/fake";
import { TopupHooks } from "../src/operations/topup/topup.hooks";
import { TopupPoller } from "../src/operations/topup/topup.poller";
import { TopupService } from "../src/operations/topup/topup.service";
import { PolicyService } from "../src/policy/policy.service";
import { seedReference } from "../src/reference/seed-reference";
import {
  cookieOf,
  createTestApp,
  newKey,
  signIn,
  testDatabaseUrl,
  testEnv,
  TransactionalDb,
  type SignedIn,
  type TestApp,
} from "./app.e2e";
import { resetTestSchema, type PoolLike } from "./db";

interface TopupBody {
  id: string;
  status: string;
  amountMinor: string;
  pocketId: string;
  transactionRef: string | null;
  gatewayRefId: string | null;
  cardMasked: string | null;
  redirectUrl: string | null;
}
interface StartBody {
  topup: TopupBody;
  redirectUrl: string;
}
interface ProblemBody {
  code: string;
  params: Record<string, unknown>;
}

const dbUrl = testDatabaseUrl();
const withDb = dbUrl ? describe : describe.skip;

const AMOUNT = 1_000_000n;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const RETURN = "http://localhost:3100/topup/return";
const MERCHANT = "00000000-0000-4000-8000-000000000000";

const pathOf = (url: string) => {
  const u = new URL(url);
  return `${u.pathname}${u.search}`;
};

async function seeded() {
  await resetTestSchema(dbUrl as string);
  const pool = new Pool({ connectionString: dbUrl });
  try {
    await seedReference(pool);
  } finally {
    await pool.end();
  }
}

/** The browser and test-hand helpers over one app and its database. */
function kit(t: () => TestApp, db: () => Pick<PoolLike, "query">) {
  const fake = () => t().app.get(FakePaymentGateway);

  async function ownerOf(s: SignedIn): Promise<string> {
    const r = await db().query<{ id: string }>(
      "SELECT id FROM owners WHERE kind = 'user' AND ref_id = $1",
      [s.user.id],
    );
    return r.rows[0]?.id as string;
  }
  async function pocketOf(s: SignedIn, code = "main"): Promise<string> {
    const r = await db().query<{ id: string }>(
      "SELECT id FROM pockets WHERE owner_id = $1 AND code = $2",
      [await ownerOf(s), code],
    );
    return r.rows[0]?.id as string;
  }
  /** A signed-in customer with a verified identity (level 1: 50,000,000 rial a day). */
  async function customer(phone?: string, level = 1): Promise<SignedIn> {
    const s = await signIn(t(), phone);
    await db().query("UPDATE users SET kyc_level = $2 WHERE id = $1", [s.user.id, level]);
    return s;
  }
  const post = (s: SignedIn, body: unknown, key: string | null = newKey()) =>
    t().inject({
      method: "POST",
      url: "/topups",
      headers: { ...s.headers, ...(key ? { "idempotency-key": key } : {}) },
      payload: body as object,
    });
  async function start(s: SignedIn, amount = AMOUNT, key = newKey()) {
    const res = await post(s, { pocketId: await pocketOf(s), amountMinor: String(amount) }, key);
    if (res.statusCode !== 201) throw new Error(`start: ${res.statusCode} ${res.body}`);
    const body = res.json<StartBody>();
    const authority = new URL(body.redirectUrl).pathname.split("/").pop() as string;
    return { id: body.topup.id, authority, body };
  }
  const read = async (s: SignedIn, id: string) =>
    (
      await t().inject({ method: "GET", url: `/topups/${id}`, headers: cookieOf(s) })
    ).json<TopupBody>();
  /** The gateway sending the browser back: no cookies, no CSRF token, nothing. */
  const callback = (authority: string, status: string) =>
    t().inject({ method: "GET", url: `/psp/callback?Authority=${authority}&Status=${status}` });
  /** Follows the fake page's button, then the redirect back to the API. */
  async function choose(redirectUrl: string, action: "ok" | "cancel" | "pending" | "fail") {
    const picked = await t().inject({ method: "GET", url: `${pathOf(redirectUrl)}/${action}` });
    expect(picked.statusCode).toBe(303);
    return t().inject({ method: "GET", url: pathOf(String(picked.headers.location)) });
  }
  const postings = async (id: string) =>
    (
      await db().query<{ n: string }>(
        "SELECT count(*) AS n FROM ledger_transactions WHERE idempotency_key = $1",
        [`op:${id}:settle`],
      )
    ).rows[0]?.n;
  const total = async (s: SignedIn) =>
    (await t().inject({ method: "GET", url: "/wallet", headers: cookieOf(s) })).json<{
      totals: { totalMinor: string };
    }>().totals.totalMinor;
  const clearing = async () =>
    (
      await db().query<{ balance: string }>(
        `SELECT a.balance::text AS balance FROM accounts a JOIN pockets p ON p.id = a.pocket_id
          WHERE p.code = 'psp_clearing' AND a.asset_id = 'rial' AND a.state = 'free'`,
      )
    ).rows[0]?.balance;
  const row = async (id: string) =>
    (
      await db().query<Record<string, unknown>>(
        `SELECT t.*, t.fee_minor::text AS fee, o.status, o.result, o.amount_rial_minor::text AS counted
           FROM topups t JOIN operations o ON o.id = t.operation_id WHERE t.operation_id = $1`,
        [id],
      )
    ).rows[0] as Record<string, unknown>;
  const audits = async (action: string) =>
    (
      await db().query<{ target_id: string; after: Record<string, unknown>; before: unknown }>(
        "SELECT target_id, before, after FROM audit_log WHERE action = $1 ORDER BY seq",
        [action],
      )
    ).rows;
  const usedToday = async (s: SignedIn) =>
    (
      await t()
        .app.get(PolicyService)
        .loadContext(s.user.id, await ownerOf(s))
    ).usedToday.txMinor;

  return {
    fake,
    ownerOf,
    pocketOf,
    customer,
    post,
    start,
    read,
    callback,
    choose,
    postings,
    total,
    clearing,
    row,
    audits,
    usedToday,
  };
}

withDb("top-up through the fake gateway (postgres)", () => {
  let db: TransactionalDb;
  let t: TestApp;
  const k = kit(
    () => t,
    () => db,
  );
  const poll = () => t.app.get(TopupService).pollDue();
  const sweep = () => t.app.get(TopupService).sweepUnverified();

  beforeAll(seeded);
  beforeEach(async () => {
    db = new TransactionalDb(dbUrl as string);
    await db.begin();
    t = await createTestApp("public", { db });
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await t.close();
    await db.rollback();
  });

  describe("the payment page's four outcomes", () => {
    it("success: pays, comes back without a session, and the money is there once", async () => {
      const s = await k.customer();
      const { id, authority, body } = await k.start(s);
      expect(body.topup).toMatchObject({ status: "pending", amountMinor: "1000000" });
      expect(body.redirectUrl).toBe(`http://localhost:4000/fake-psp/pay/${authority}`);
      expect(body.topup.redirectUrl).toBe(body.redirectUrl);

      const page = await t.inject({ method: "GET", url: pathOf(body.redirectUrl) });
      expect(page.statusCode).toBe(200);
      for (const action of ["ok", "cancel", "pending", "fail"]) {
        expect(page.body).toContain(`/fake-psp/pay/${authority}/${action}`);
      }

      const back = await k.choose(body.redirectUrl, "ok");
      expect(back.statusCode).toBe(303);
      expect(back.headers.location).toBe(`${RETURN}?id=${id}`);
      expect(back.headers["cache-control"]).toBe("no-store");

      const done = await k.read(s, id);
      expect(done).toMatchObject({
        status: "succeeded",
        amountMinor: "1000000",
        cardMasked: "502229******1234",
        redirectUrl: null,
      });
      expect(done.transactionRef).toMatch(/^KF-/);
      expect(done.gatewayRefId).toMatch(/^\d+$/);
      expect(JSON.stringify(done)).not.toMatch(/cardHash|card_hash/);
      expect(await k.total(s)).toBe("1000000");
      expect(await k.clearing()).toBe("-1000000");
      expect(await k.postings(id)).toBe("1");

      // Exactly the requested amount is credited; the fee is only recorded.
      expect(await k.row(id)).toMatchObject({
        status: "succeeded",
        counted: "1000000",
        fee: "3500",
        fee_type: "Merchant",
        next_check_at: null,
      });
      expect((await k.row(id)).card_hash).toMatch(/^[0-9A-F]{64}$/);
      const history = await t.inject({ method: "GET", url: "/transactions", headers: cookieOf(s) });
      expect(history.json<{ items: unknown[] }>().items).toEqual([
        expect.objectContaining({ type: "topup", ref: done.transactionRef }),
      ]);
      expect(await k.audits("operation.topup.create")).toHaveLength(1);
      expect(await k.audits("topup.succeeded")).toEqual([
        expect.objectContaining({ target_id: s.user.id }),
      ]);
    });

    it("cancel: nothing is credited and the day's limit is free again", async () => {
      const s = await k.customer();
      const { id, body } = await k.start(s);
      expect(await k.usedToday(s)).toBe(AMOUNT);
      const back = await k.choose(body.redirectUrl, "cancel");
      expect(back.headers.location).toBe(`${RETURN}?id=${id}`);
      expect(await k.read(s, id)).toMatchObject({ status: "cancelled", transactionRef: null });
      expect(await k.total(s)).toBe("0");
      expect(await k.postings(id)).toBe("0");
      expect(await k.usedToday(s)).toBe(0n);
      expect(await k.audits("topup.cancelled")).toHaveLength(1);
    });

    it("fail: the browser claims success, verification says no, and nothing is credited", async () => {
      const s = await k.customer();
      const { id, body } = await k.start(s);
      await k.choose(body.redirectUrl, "fail");
      expect(await k.read(s, id)).toMatchObject({ status: "failed" });
      expect(await k.postings(id)).toBe("0");
      expect(await k.total(s)).toBe("0");
    });

    it("pending: the bank is silent at first and the worker credits it later", async () => {
      const s = await k.customer();
      const { id, body } = await k.start(s);
      await k.choose(body.redirectUrl, "pending");
      expect(await k.read(s, id)).toMatchObject({ status: "pending" });
      t.clock.advance(16_000);
      await t.app.get(TopupPoller).runOnce();
      expect(await k.read(s, id)).toMatchObject({ status: "succeeded" });
      expect(await k.postings(id)).toBe("1");
      expect(await k.total(s)).toBe("1000000");
    });
  });

  describe("the callback is never believed", () => {
    it("credits once however often the browser comes back", async () => {
      const s = await k.customer();
      const { id, authority } = await k.start(s);
      k.fake().pay(authority);
      for (let i = 0; i < 3; i++) expect((await k.callback(authority, "OK")).statusCode).toBe(303);
      await k.callback(authority, "NOK");
      expect(await k.postings(id)).toBe("1");
      expect(await k.total(s)).toBe("1000000");
      expect(k.fake().calls.verify).toBe(1);
      expect(await k.read(s, id)).toMatchObject({ status: "succeeded" });
    });

    it("credits a payment the gateway had already verified (101)", async () => {
      const s = await k.customer();
      const { id, authority } = await k.start(s);
      k.fake().tamper(authority, { status: "VERIFIED" });
      await k.callback(authority, "OK");
      expect(await k.postings(id)).toBe("1");
      expect((await k.audits("topup.succeeded"))[0]?.after).toMatchObject({
        alreadyVerified: true,
      });
    });

    it("credits a paid top-up even when the address says NOK", async () => {
      const s = await k.customer();
      const { id, authority } = await k.start(s);
      k.fake().pay(authority);
      await k.callback(authority, "NOK");
      expect(await k.read(s, id)).toMatchObject({ status: "succeeded" });
    });

    it("an early NOK cancels, and a payment made afterwards is still credited", async () => {
      const s = await k.customer();
      const { id, authority } = await k.start(s);
      await k.callback(authority, "NOK");
      expect(await k.read(s, id)).toMatchObject({ status: "cancelled" });
      k.fake().pay(authority);
      expect(await sweep()).toBe(1);
      expect(await k.read(s, id)).toMatchObject({ status: "succeeded" });
      expect(await k.postings(id)).toBe("1");
      expect((await k.audits("topup.succeeded"))[0]?.before).toEqual({ status: "cancelled" });
      expect(await k.usedToday(s)).toBe(AMOUNT);
    });

    it("a claimed success with no payment credits nothing; the real one later does", async () => {
      const s = await k.customer();
      const { id, authority } = await k.start(s);
      await k.callback(authority, "OK");
      expect(await k.read(s, id)).toMatchObject({ status: "failed" });
      expect(await k.postings(id)).toBe("0");
      k.fake().tamper(authority, { status: "PAID" });
      await k.callback(authority, "OK");
      expect(await k.read(s, id)).toMatchObject({ status: "succeeded" });
      expect(await k.postings(id)).toBe("1");
    });

    it("an unknown or malformed payment id only sends the browser home", async () => {
      for (const url of [
        "/psp/callback",
        "/psp/callback?Authority=Fnobody&Status=OK",
        "/psp/callback?Authority=..%2F..&Status=OK",
      ]) {
        const res = await t.inject({ method: "GET", url });
        expect(res.statusCode).toBe(303);
        expect(res.headers.location).toBe(RETURN);
      }
      expect(k.fake().calls.verify + k.fake().calls.inquiry).toBe(0);
    });

    it("verifies our stored amount: a different one at the gateway needs review", async () => {
      const s = await k.customer();
      const { id, authority } = await k.start(s);
      k.fake().pay(authority);
      k.fake().tamper(authority, { amountRialMinor: 10_000n });
      await k.callback(authority, "OK");
      expect(await k.read(s, id)).toMatchObject({ status: "needs_review", transactionRef: null });
      expect(await k.postings(id)).toBe("0");
      expect(await k.row(id)).toMatchObject({
        review_reason: "amount_mismatch",
        last_psp_code: "-50",
        next_check_at: null,
        result: { reason: "amount_mismatch", pspCode: "-50", authority },
      });
      expect(await k.audits("topup.needs_review")).toEqual([
        expect.objectContaining({
          target_id: s.user.id,
          after: expect.objectContaining({ operationId: id, reason: "amount_mismatch" }),
        }),
      ]);
      // Automation stops there, and the amount still counts against the day.
      k.fake().tamper(authority, { amountRialMinor: AMOUNT });
      await k.callback(authority, "OK");
      t.clock.advance(HOUR);
      await poll();
      await sweep();
      expect(await k.read(s, id)).toMatchObject({ status: "needs_review" });
      expect(await k.postings(id)).toBe("0");
      expect(await k.usedToday(s)).toBe(AMOUNT);
    });

    it("a payment the gateway does not know needs review", async () => {
      const s = await k.customer();
      const { id } = await k.start(s);
      await db.query("UPDATE topups SET authority = 'Fforgotten' WHERE operation_id = $1", [id]);
      await k.callback("Fforgotten", "OK");
      expect(await k.row(id)).toMatchObject({
        status: "needs_review",
        review_reason: "unknown_payment",
      });
    });

    it("a failed credit leaves nothing behind and the worker repeats it", async () => {
      const s = await k.customer();
      const { id, authority } = await k.start(s);
      k.fake().pay(authority);
      const hook = jest
        .spyOn(t.app.get(TopupHooks), "afterCredit")
        .mockRejectedValueOnce(new Error("disk full"));
      const back = await k.callback(authority, "OK");
      expect(back.headers.location).toBe(`${RETURN}?id=${id}`);
      expect(await k.read(s, id)).toMatchObject({ status: "pending" });
      expect(await k.postings(id)).toBe("0");
      expect(await k.total(s)).toBe("0");
      // The gateway has it as verified now; the armed re-check finds that and credits.
      t.clock.advance(MINUTE + 1000);
      await poll();
      expect(await k.read(s, id)).toMatchObject({ status: "succeeded" });
      expect(await k.postings(id)).toBe("1");
      expect(hook).toHaveBeenCalledTimes(2);
      expect(hook.mock.calls[1]?.[1]).toMatchObject({ operationId: id, amountMinor: AMOUNT });
    });
  });

  describe("the worker", () => {
    it("credits a payment whose browser never came back", async () => {
      const s = await k.customer();
      const { id, authority } = await k.start(s);
      k.fake().pay(authority);
      expect(await poll()).toBe(0);
      t.clock.advance(MINUTE + 1000);
      expect(await poll()).toBe(1);
      expect(await k.read(s, id)).toMatchObject({ status: "succeeded" });
      expect(await poll()).toBe(0);
    });

    it("expires an unpaid one after 30 minutes and still credits a late success", async () => {
      const s = await k.customer();
      const { id, authority } = await k.start(s);
      t.clock.advance(MINUTE + 1000);
      await poll();
      expect(await k.read(s, id)).toMatchObject({ status: "pending" });
      t.clock.advance(30 * MINUTE);
      await poll();
      expect(await k.read(s, id)).toMatchObject({ status: "expired", redirectUrl: null });
      expect(await k.usedToday(s)).toBe(0n);
      expect(await k.audits("topup.expired")).toHaveLength(1);

      k.fake().pay(authority);
      t.clock.advance(31 * MINUTE);
      await poll();
      expect(await k.read(s, id)).toMatchObject({ status: "succeeded" });
      expect(await k.postings(id)).toBe("1");
    });

    it("settles an overdue one with verify when inquiry gives nothing", async () => {
      const s = await k.customer();
      const { id } = await k.start(s);
      k.fake().down.add("inquiry");
      t.clock.advance(31 * MINUTE);
      await poll();
      expect(await k.read(s, id)).toMatchObject({ status: "expired" });
    });

    it("hands a payment it could not ask about for a day to staff", async () => {
      const s = await k.customer();
      const { id } = await k.start(s);
      for (const m of ["inquiry", "verify", "unVerified"] as const) k.fake().down.add(m);
      t.clock.advance(31 * MINUTE);
      await poll();
      expect(await k.read(s, id)).toMatchObject({ status: "pending" });
      t.clock.advance(24 * HOUR);
      await poll();
      expect(await k.row(id)).toMatchObject({
        status: "needs_review",
        review_reason: "unresolved",
        next_check_at: null,
      });
    });

    it("stops watching an expired payment after a day", async () => {
      const s = await k.customer();
      const { id } = await k.start(s);
      t.clock.advance(31 * MINUTE);
      await poll();
      expect((await k.row(id)).next_check_at).not.toBeNull();
      t.clock.advance(24 * HOUR);
      await poll();
      expect(await k.row(id)).toMatchObject({ status: "expired", next_check_at: null });
      expect(await sweep()).toBe(0);
    });

    it("closes a row whose request to the gateway died", async () => {
      const s = await k.customer();
      const { id } = await k.start(s);
      await db.query("UPDATE operations SET status = 'created' WHERE id = $1", [id]);
      await db.query("UPDATE topups SET authority = NULL WHERE operation_id = $1", [id]);
      t.clock.advance(3 * MINUTE);
      await poll();
      expect(await k.row(id)).toMatchObject({ status: "failed", next_check_at: null });
    });

    it("never resolves one gateway's payment through another", async () => {
      const s = await k.customer();
      const { id, authority } = await k.start(s);
      k.fake().pay(authority);
      await db.query("UPDATE topups SET psp_sandbox = false WHERE operation_id = $1", [id]);
      expect((await k.callback(authority, "OK")).headers.location).toBe(RETURN);
      t.clock.advance(MINUTE + 1000);
      expect(await poll()).toBe(0);
      expect(await sweep()).toBe(0);
      expect(await k.postings(id)).toBe("0");
    });
  });

  describe("starting a top-up", () => {
    it("replays the same key and refuses it for a different request", async () => {
      const s = await k.customer();
      const pocketId = await k.pocketOf(s);
      const key = newKey();
      const body = { pocketId, amountMinor: "1000000" };
      const first = await k.post(s, body, key);
      const again = await k.post(s, body, key);
      expect(again.statusCode).toBe(201);
      expect(again.headers["idempotent-replayed"]).toBe("true");
      expect(again.json()).toEqual(first.json());
      expect(k.fake().calls.request).toBe(1);
      const other = await k.post(s, { pocketId, amountMinor: "2000000" }, key);
      expect(other.statusCode).toBe(409);
      expect(other.json<ProblemBody>().code).toBe("IDEMPOTENCY_KEY_REUSED");

      // Also after the stored response has expired: the operation remembers its key.
      t.clock.advance(25 * HOUR);
      const later = await k.post(s, body, key);
      expect(later.json<StartBody>().topup.id).toBe(first.json<StartBody>().topup.id);
      expect(k.fake().calls.request).toBe(1);
    });

    it("answers 503 when the gateway gives no payment, and the same key can try again", async () => {
      const s = await k.customer();
      const body = { pocketId: await k.pocketOf(s), amountMinor: "1000000" };
      const key = newKey();
      k.fake().down.add("request");
      const refused = await k.post(s, body, key);
      expect(refused.statusCode).toBe(503);
      expect(refused.json<ProblemBody>().code).toBe("PSP_UNAVAILABLE");
      expect(await k.usedToday(s)).toBe(0n);
      expect(await k.audits("topup.request_failed")).toHaveLength(1);

      k.fake().down.delete("request");
      const ok = await k.post(s, body, key);
      expect(ok.statusCode).toBe(201);
      expect(ok.json<StartBody>().topup.status).toBe("pending");
      expect(await k.usedToday(s)).toBe(AMOUNT);
      const n = await db.query<{ n: string }>("SELECT count(*) AS n FROM operations");
      expect(n.rows[0]?.n).toBe("1");
    });

    it("gives someone else's pocket and top-up the same 404 as ones that do not exist", async () => {
      const a = await k.customer("09121234567");
      const b = await k.customer("09351112233");
      const stolen = await k.post(b, { pocketId: await k.pocketOf(a), amountMinor: "1000000" });
      expect(stolen.statusCode).toBe(404);
      const { id } = await k.start(a);
      for (const url of [`/topups/${id}`, `/topups/${newKey()}`]) {
        const res = await t.inject({ method: "GET", url, headers: cookieOf(b) });
        expect(res.statusCode).toBe(404);
        expect(res.json<ProblemBody>().code).toBe("NOT_FOUND");
      }
    });

    it("refuses bad requests before anything is recorded", async () => {
      const s = await k.customer();
      const pocketId = await k.pocketOf(s);
      const good = { pocketId, amountMinor: "1000000" };
      for (const body of [
        {},
        { pocketId },
        { pocketId: "x", amountMinor: "1000000" },
        { pocketId, amountMinor: 1000000 },
        { pocketId, amountMinor: "0" },
        { pocketId, amountMinor: "-5" },
        { pocketId, amountMinor: "1.5" },
        { ...good, status: "succeeded" },
      ]) {
        const res = await k.post(s, body);
        expect(res.statusCode).toBe(400);
        expect(res.json<ProblemBody>().code).toBe("VALIDATION");
      }
      for (const amountMinor of ["9999", "1000000001"]) {
        const res = await k.post(s, { pocketId, amountMinor });
        expect(res.statusCode).toBe(422);
        expect(res.json<ProblemBody>()).toMatchObject({
          code: "AMOUNT_OUT_OF_RANGE",
          params: { minMinor: "10000", maxMinor: "1000000000" },
        });
      }
      expect((await k.post(s, good, null)).json<ProblemBody>().code).toBe(
        "IDEMPOTENCY_KEY_REQUIRED",
      );
      const noCsrf = await t.inject({
        method: "POST",
        url: "/topups",
        headers: { cookie: s.headers.cookie ?? "", "idempotency-key": newKey() },
        payload: good,
      });
      expect(noCsrf.statusCode).toBe(403);
      const anonymous = await t.inject({ method: "GET", url: `/topups/${newKey()}` });
      expect(anonymous.statusCode).toBe(401);
      expect(k.fake().calls.request).toBe(0);
    });

    it("applies the rules: identity, daily limit counting pending ones, outage, suspension", async () => {
      const s = await k.customer(undefined, 0);
      const pocketId = await k.pocketOf(s);
      const ask = (amountMinor: string) => k.post(s, { pocketId, amountMinor });
      expect((await ask("1000000")).json<ProblemBody>().code).toBe("KYC_REQUIRED");

      await db.query("UPDATE users SET kyc_level = 1 WHERE id = $1", [s.user.id]);
      const first = await k.start(s, 40_000_000n);
      const over = await ask("20000000");
      expect(over.json<ProblemBody>()).toMatchObject({
        code: "DAILY_LIMIT",
        params: { scope: "tx", left: "10000000" },
      });
      await k.callback(first.authority, "NOK");
      expect((await ask("20000000")).statusCode).toBe(201);

      await db.query("INSERT INTO feature_flags (key, enabled) VALUES ('kif.down', true)");
      expect((await ask("1000000")).json<ProblemBody>().code).toBe("PRODUCT_UNAVAILABLE");
      await db.query("UPDATE feature_flags SET enabled = false");
      await db.query("UPDATE users SET status = 'suspended' WHERE id = $1", [s.user.id]);
      expect((await ask("1000000")).json<ProblemBody>().code).toBe("ACCOUNT_SUSPENDED");
    });

    it("takes deposits into a locked pocket (a lock stops money leaving)", async () => {
      const s = await k.customer();
      const pocketId = await k.pocketOf(s);
      await db.query("UPDATE pockets SET locked_until = '2030-01-01' WHERE id = $1", [pocketId]);
      expect((await k.post(s, { pocketId, amountMinor: "1000000" })).statusCode).toBe(201);
    });
  });
});

// Real connections: the locks, not the single pinned test connection, have to hold.
withDb("top-up under concurrency (postgres)", () => {
  let pool: Pool;
  let t: TestApp;
  const k = kit(
    () => t,
    () => pool as unknown as PoolLike,
  );

  beforeAll(async () => {
    await seeded();
    pool = new Pool({ connectionString: dbUrl });
    t = await createTestApp("public", { db: pool as unknown as PoolLike });
  });
  // Closing the app ends the pool it was given.
  afterAll(() => t.close());

  it("simultaneous callbacks, sweeps and polls credit exactly once", async () => {
    const s = await k.customer("09121234567");
    const { id, authority } = await k.start(s);
    k.fake().pay(authority);
    t.clock.advance(MINUTE + 1000);
    const service = t.app.get(TopupService);
    await Promise.all([
      ...Array.from({ length: 6 }, () => k.callback(authority, "OK")),
      k.callback(authority, "NOK"),
      service.pollDue(),
      service.sweepUnverified(),
    ]);
    expect(await k.postings(id)).toBe("1");
    expect(await k.total(s)).toBe("1000000");
    expect(await k.row(id)).toMatchObject({ status: "succeeded" });
    expect(await k.audits("topup.succeeded")).toHaveLength(1);
  });

  it("two requests at once cannot both pass the daily limit", async () => {
    const s = await k.customer("09351112233");
    const pocketId = await k.pocketOf(s);
    const body = { pocketId, amountMinor: "30000000" };
    const results = await Promise.all([k.post(s, body), k.post(s, body)]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 403]);
  });
});

// The real adapter wired into the app, with `fetch` replaced: no test ever reaches Zarinpal.
withDb("top-up with the Zarinpal adapter and a mocked gateway (postgres)", () => {
  let db: TransactionalDb;
  let t: TestApp;
  const k = kit(
    () => t,
    () => db,
  );

  beforeAll(seeded);
  beforeEach(async () => {
    db = new TransactionalDb(dbUrl as string);
    await db.begin();
    t = await createTestApp("public", {
      db,
      env: {
        PSP_PROVIDER: "zarinpal",
        ZARINPAL_MERCHANT_ID: MERCHANT,
        PSP_CALLBACK_BASE_URL: "https://pay.example.ir/",
      },
    });
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await t.close();
    await db.rollback();
  });

  it("requests, redirects to StartPay and credits after verifying the stored amount", async () => {
    const authority = "A0000000000000000000000000000wwOGYpd";
    const sent: { url: string; body: Record<string, unknown> }[] = [];
    jest.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      sent.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      const data = String(url).endsWith("request.json")
        ? { code: 100, authority }
        : { code: 100, ref_id: 201, card_pan: "502229******5995", fee: 0, fee_type: "Merchant" };
      return Promise.resolve(new Response(JSON.stringify({ data, errors: [] })));
    });
    const s = await k.customer();
    const res = await k.post(s, { pocketId: await k.pocketOf(s), amountMinor: "250000" });
    expect(res.statusCode).toBe(201);
    const { topup, redirectUrl } = res.json<StartBody>();
    expect(redirectUrl).toBe(`https://payment.zarinpal.com/pg/StartPay/${authority}`);
    expect(sent[0]?.body).toMatchObject({
      amount: 250_000,
      currency: "IRR",
      callback_url: "https://pay.example.ir/psp/callback",
    });

    await k.callback(authority, "OK");
    expect(sent[1]).toEqual({
      url: "https://payment.zarinpal.com/pg/v4/payment/verify.json",
      body: { merchant_id: MERCHANT, authority, amount: 250_000 },
    });
    expect(await k.read(s, topup.id)).toMatchObject({ status: "succeeded", gatewayRefId: "201" });
    // The merchant id is nowhere in what we keep.
    const kept = await db.query<{ all: string }>(
      `SELECT string_agg(coalesce(result::text,'') || request::text, ' ') ||
              (SELECT coalesce(string_agg(coalesce(after::text,''), ' '), '') FROM audit_log) AS all
         FROM operations`,
    );
    expect(kept.rows[0]?.all).not.toContain(MERCHANT);
  });

  it("has no fake payment page", async () => {
    const res = await t.inject({ method: "GET", url: "/fake-psp/pay/Fanything" });
    expect(res.statusCode).toBe(404);
    expect(res.json<ProblemBody>().code).toBe("NOT_FOUND");
  });
});

describe("payment gateway settings", () => {
  const base = testEnv() as unknown as Record<string, unknown>;
  const raw: Record<string, string> = {
    DATABASE_URL: String(base.DATABASE_URL),
    REDIS_URL: "redis://localhost:6379",
    CLIENT_ORIGIN: "https://app.example.ir",
    COOKIE_SECRET: "e2e-only-cookie-secret-e2e-only-cookie-secret",
    ENCRYPTION_KEY: "0123456789abcdef".repeat(4),
  };
  const production = {
    ...raw,
    NODE_ENV: "production",
    SMS_PROVIDER: "kavenegar",
    KAVENEGAR_API_KEY: "k",
    KAVENEGAR_OTP_TEMPLATE: "t",
    KYC_PROVIDER: "none",
    PSP_PROVIDER: "zarinpal",
    ZARINPAL_MERCHANT_ID: MERCHANT,
    PSP_CALLBACK_BASE_URL: "https://api.example.ir",
  };

  it("production takes only the real gateway with an https callback", () => {
    expect(loadEnv(production).PSP_PROVIDER).toBe("zarinpal");
    expect(() => loadEnv({ ...production, PSP_PROVIDER: "fake" })).toThrow(/PSP_PROVIDER=fake/);
    expect(() => loadEnv({ ...production, ZARINPAL_SANDBOX: "true" })).toThrow(/ZARINPAL_SANDBOX/);
    for (const url of ["", "http://api.example.ir"]) {
      const env = { ...production, PSP_CALLBACK_BASE_URL: url || undefined };
      expect(() => loadEnv(env)).toThrow(/PSP_CALLBACK_BASE_URL/);
    }
  });

  it("Zarinpal needs a merchant id, and a bad one is not echoed back", () => {
    expect(() => loadEnv({ ...raw, PSP_PROVIDER: "zarinpal" })).toThrow(/ZARINPAL_MERCHANT_ID/);
    let message = "";
    try {
      loadEnv({ ...raw, PSP_PROVIDER: "zarinpal", ZARINPAL_MERCHANT_ID: "not-a-real-id-123" });
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toContain("ZARINPAL_MERCHANT_ID");
    expect(message).not.toContain("not-a-real-id-123");
  });
});
