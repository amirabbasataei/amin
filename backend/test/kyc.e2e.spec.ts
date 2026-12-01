import { ibanFromBban } from "../src/banking/iban";
import { FakeBankInquiry, FakeIdentityInquiry, FakeKycProvider } from "../src/kyc/fakes";
import { KycService } from "../src/kyc/kyc.service";
import { nationalIdCheckDigit } from "../src/kyc/national-id";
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

interface ProblemBody {
  code: string;
  params: Record<string, unknown>;
  status: number;
}

const dbUrl = testDatabaseUrl();
const withDb = dbUrl ? describe : describe.skip;

const PHONE = "09121234567";
const E164 = "+989121234567";
const OTHER_PHONE = "09351112233";
const SECRET = "webhook-secret-0123456789";
const BIRTH = { year: 1370, month: 5, day: 17 };

const withCheck = (nine: string) => `${nine}${nationalIdCheckDigit(nine)}`;
/** Valid national IDs. `STRANGER` starts with 9, which the fake Shahkar treats as someone else's number. */
const NID = withCheck("123456789");
const NID2 = withCheck("234567891");
const STRANGER = withCheck("987654321");

/** A valid Parsian (054) IBAN whose last digit steers the fake bank: 1 = own, 9 = someone else, 8 = unknown, 7 = closed. */
const iban = (last: number, middle = "0105180021273113") => ibanFromBban(`054${middle}00${last}`);

withDb("KYC and bank accounts (postgres)", () => {
  let db: TransactionalDb;
  let t: TestApp;
  let provider: FakeKycProvider;
  let identity: FakeIdentityInquiry;
  let bank: FakeBankInquiry;

  beforeAll(async () => {
    await resetTestSchema(dbUrl as string);
  });
  beforeEach(async () => {
    db = new TransactionalDb(dbUrl as string);
    await db.begin();
    await db.query(
      `INSERT INTO kyc_limits (level, daily_tx_minor, daily_withdraw_minor, placeholder, effective_from)
       VALUES (1, '50000000', '20000000', true, '2026-01-01'),
              (2, '500000000', '200000000', true, '2026-01-01'),
              (3, '5000000000', '2000000000', true, '2026-01-01')`,
    );
    t = await createTestApp("public", { db, env: { KYC_WEBHOOK_SECRET: SECRET } });
    provider = t.app.get(FakeKycProvider);
    provider.autoApproveAfterMs = Number.POSITIVE_INFINITY;
    identity = t.app.get(FakeIdentityInquiry);
    bank = t.app.get(FakeBankInquiry);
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
  const get = (s: SignedIn, url: string) => t.inject({ method: "GET", url, headers: cookieOf(s) });
  const del = (s: SignedIn, url: string) =>
    t.inject({ method: "DELETE", url, headers: { ...s.headers, "idempotency-key": newKey() } });
  const problem = (res: { json: <T>() => T }) => res.json<ProblemBody>();
  const webhook = (ref: string, secret: string | null = SECRET) =>
    t.inject({
      method: "POST",
      url: "/webhooks/kyc",
      headers: secret === null ? {} : { "x-webhook-secret": secret },
      payload: { providerRef: ref },
    });

  const verifyIdentity = (s: SignedIn, nationalId = NID, birthDate = BIRTH) =>
    post(s, "/kyc/identity", { nationalId, birthDate });
  async function level1(phone = PHONE) {
    const s = await signIn(t, phone);
    const res = await verifyIdentity(s, phone === PHONE ? NID : NID2);
    expect(res.statusCode).toBe(200);
    return s;
  }
  const levelOf = async (s: SignedIn) =>
    (await get(s, "/me")).json<{ kycLevel: number }>().kycLevel;
  const auditActions = async () =>
    (await db.query<{ action: string }>("SELECT action FROM audit_log ORDER BY seq")).rows.map(
      (r) => r.action,
    );

  async function stepUpWithOtp(s: SignedIn, purpose: string, phone = E164) {
    t.clock.advance(61_000);
    expect((await post(s, "/auth/step-up/otp/request", { purpose })).statusCode).toBe(202);
    const code = t.sms.lastCode(phone);
    expect((await post(s, "/auth/step-up/otp", { purpose, code }, null)).statusCode).toBe(200);
  }

  describe("level 1: identity", () => {
    it("starts at level 0 with nothing verified", async () => {
      const s = await signIn(t);
      expect(s.user.kycLevel).toBe(0);
      const res = await get(s, "/kyc");
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        level: 0,
        identity: { verified: false, nationalId: null },
        nextLevel: 1,
        canStartNext: true,
        cases: [],
      });
    });

    it("verifies a matching national ID, stores it sealed and raises the level", async () => {
      const s = await signIn(t);
      const res = await verifyIdentity(s);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ level: 1, firstName: "علی", lastName: "رضایی" });
      expect(await levelOf(s)).toBe(1);

      const row = (
        await db.query<{ national_id_enc: string; national_id_hash: string; full_name: string }>(
          "SELECT national_id_enc, national_id_hash, full_name FROM users WHERE phone_e164 = $1",
          [E164],
        )
      ).rows[0];
      expect(row?.national_id_enc).toMatch(/^v1:/);
      expect(row?.national_id_enc).not.toContain(NID);
      expect(row?.national_id_hash).not.toContain(NID);
      expect(row?.full_name).toBe("علی رضایی");

      const status = (await get(s, "/kyc")).json<{
        identity: { verified: boolean; nationalId: string };
        nextLevel: number;
      }>();
      expect(status.identity).toMatchObject({
        verified: true,
        nationalId: "******6789".replace("6789", NID.slice(-4)),
      });
      expect(status.nextLevel).toBe(2);
      // The audit log never holds the ID.
      const logged = JSON.stringify((await db.query("SELECT * FROM audit_log")).rows);
      expect(logged).not.toContain(NID);
      expect(await auditActions()).toContain("kyc.identity_verified");
    });

    it("accepts Persian digits", async () => {
      const s = await signIn(t);
      const persian = NID.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)] as string);
      expect((await verifyIdentity(s, persian)).statusCode).toBe(200);
    });

    it("refuses a national ID with a wrong check digit without calling a provider", async () => {
      const s = await signIn(t);
      const wrong = `${NID.slice(0, 9)}${(Number(NID[9]) + 1) % 10}`;
      const res = await verifyIdentity(s, wrong);
      expect(res.statusCode).toBe(400);
      expect(problem(res).code).toBe("NATIONAL_ID_INVALID");
      expect(identity.calls).toEqual([]);
    });

    it("refuses a malformed national ID as a validation error", async () => {
      const s = await signIn(t);
      const res = await post(s, "/kyc/identity", { nationalId: "12ab", birthDate: BIRTH });
      expect(res.statusCode).toBe(400);
      expect(problem(res).code).toBe("VALIDATION");
    });

    it("refuses an impossible birth date", async () => {
      const s = await signIn(t);
      const res = await verifyIdentity(s, NID, { year: 1370, month: 9, day: 31 });
      expect(res.statusCode).toBe(400);
      expect(problem(res).code).toBe("VALIDATION");
    });

    it("refuses an ID that Shahkar says belongs to another mobile number, and keeps level 0", async () => {
      const s = await signIn(t);
      const res = await verifyIdentity(s, STRANGER);
      expect(res.statusCode).toBe(422);
      expect(problem(res)).toMatchObject({
        code: "KYC_IDENTITY_MISMATCH",
        params: { reason: "MOBILE_MISMATCH" },
      });
      expect(await levelOf(s)).toBe(0);
      const cases = (await get(s, "/kyc")).json<{
        cases: { level: number; status: string; reasonCode: string }[];
      }>();
      expect(cases.cases[0]).toMatchObject({
        level: 1,
        status: "rejected",
        reasonCode: "MOBILE_MISMATCH",
      });
      expect(await auditActions()).toContain("kyc.identity_failed");
    });

    it("refuses when the registry does not know the birth date", async () => {
      const s = await signIn(t);
      const res = await verifyIdentity(s, NID, { year: 1300, month: 1, day: 1 });
      expect(res.statusCode).toBe(422);
      expect(problem(res).params.reason).toBe("REGISTRY_MISMATCH");
      expect(await levelOf(s)).toBe(0);
    });

    it("does not tell a stranger whether an ID is registered here: the mobile must match first", async () => {
      await level1();
      identity.register(NID, { mobileE164: E164, firstName: "علی", lastName: "رضایی" });
      const other = await signIn(t, OTHER_PHONE);
      const res = await verifyIdentity(other, NID);
      expect(res.statusCode).toBe(422);
      expect(problem(res).code).toBe("KYC_IDENTITY_MISMATCH");
    });

    it("allows one account per national ID", async () => {
      await level1();
      // Shahkar says the second number also belongs to this ID (e.g. a recycled number).
      identity.register(NID, { mobileE164: "+989351112233", firstName: "علی", lastName: "رضایی" });
      const other = await signIn(t, OTHER_PHONE);
      const res = await verifyIdentity(other, NID);
      expect(res.statusCode).toBe(409);
      expect(problem(res).code).toBe("KYC_IDENTITY_IN_USE");
      expect(await levelOf(other)).toBe(0);
    });

    it("cannot be redone or changed once verified", async () => {
      const s = await level1();
      const again = await verifyIdentity(s, NID2);
      expect(again.statusCode).toBe(409);
      expect(problem(again).code).toBe("KYC_ALREADY_VERIFIED");
    });

    it("replays the same response for the same idempotency key", async () => {
      const s = await signIn(t);
      const key = newKey();
      const first = await post(s, "/kyc/identity", { nationalId: NID, birthDate: BIRTH }, key);
      const second = await post(s, "/kyc/identity", { nationalId: NID, birthDate: BIRTH }, key);
      expect(second.statusCode).toBe(200);
      expect(second.headers["idempotent-replayed"]).toBe("true");
      expect(second.json()).toEqual(first.json());
      expect(identity.calls).toHaveLength(2); // one check (matchMobile + lookupName), not two
    });

    it("limits how often IDs can be tried", async () => {
      const s = await signIn(t);
      for (let i = 0; i < 5; i++) {
        expect((await verifyIdentity(s, STRANGER)).statusCode).toBe(422);
      }
      const sixth = await verifyIdentity(s, NID);
      expect(sixth.statusCode).toBe(429);
      expect(problem(sixth).code).toBe("RATE_LIMITED");
      t.clock.advance(61 * 60 * 1000);
      expect((await verifyIdentity(s, NID)).statusCode).toBe(200);
    });

    it("answers 503 when the provider is down and decides nothing", async () => {
      const s = await signIn(t);
      identity.unavailable();
      const res = await verifyIdentity(s);
      expect(res.statusCode).toBe(503);
      expect(problem(res).code).toBe("KYC_PROVIDER_UNAVAILABLE");
      expect(await levelOf(s)).toBe(0);
      identity.unavailable(false);
      expect((await verifyIdentity(s)).statusCode).toBe(200);
    });

    it("has no way for the customer to set their own level", async () => {
      const s = await signIn(t);
      for (const [method, url] of [
        ["PATCH", "/me"],
        ["PUT", "/me"],
        ["POST", "/me"],
        ["PUT", "/kyc"],
        ["POST", "/kyc"],
      ] as const) {
        const res = await t.inject({
          method,
          url,
          headers: { ...s.headers, "idempotency-key": newKey() },
          payload: { kycLevel: 3, level: 3 },
        });
        expect([404, 405]).toContain(res.statusCode);
      }
      // A level in the body is ignored: the level comes from the checks, not from what is sent.
      const res = await post(s, "/kyc/identity", {
        nationalId: NID,
        birthDate: BIRTH,
        kycLevel: 3,
      });
      expect(res.statusCode).toBe(200);
      expect(await levelOf(s)).toBe(1);
    });
  });

  describe("levels 2 and 3: provider cases", () => {
    it("needs level 1 first", async () => {
      const s = await signIn(t);
      const res = await post(s, "/kyc/2/start");
      expect(res.statusCode).toBe(409);
      expect(problem(res)).toMatchObject({
        code: "KYC_PREREQUISITE",
        params: { required: 1, current: 0 },
      });
      const s1 = await level1(OTHER_PHONE);
      const three = await post(s1, "/kyc/3/start");
      expect(problem(three)).toMatchObject({
        code: "KYC_PREREQUISITE",
        params: { required: 2, current: 1 },
      });
    });

    it("rejects a level that does not exist", async () => {
      const s = await level1();
      expect((await post(s, "/kyc/4/start")).statusCode).toBe(400);
      expect((await post(s, "/kyc/1/start")).statusCode).toBe(400);
    });

    it("opens a pending case, allows only one at a time, and a webhook upgrades the level", async () => {
      const s = await level1();
      const started = await post(s, "/kyc/2/start");
      expect(started.statusCode).toBe(201);
      const view = started.json<{ case: { id: string; level: number; status: string } }>().case;
      expect(view).toMatchObject({ level: 2, status: "pending" });
      expect(provider.started).toHaveLength(1);

      const second = await post(s, "/kyc/2/start");
      expect(second.statusCode).toBe(409);
      expect(problem(second).code).toBe("KYC_CASE_OPEN");
      expect((await get(s, "/kyc")).json<{ canStartNext: boolean }>().canStartNext).toBe(false);

      // The provider has not decided: the webhook is only a pointer, so nothing changes.
      const ref = provider.lastRef();
      expect((await webhook(ref)).statusCode).toBe(200);
      expect(await levelOf(s)).toBe(1);

      provider.decide(ref, "approved");
      expect((await webhook(ref)).statusCode).toBe(200);
      expect(await levelOf(s)).toBe(2);
      const status = (await get(s, "/kyc")).json<{
        level: number;
        nextLevel: number;
        cases: { status: string }[];
      }>();
      expect(status).toMatchObject({ level: 2, nextLevel: 3 });
      expect(status.cases[0]?.status).toBe("approved");
      expect(await auditActions()).toEqual(
        expect.arrayContaining(["kyc.case_started", "kyc.case_decided", "kyc.level_changed"]),
      );

      // Replaying the webhook decides nothing twice.
      const before = (await auditActions()).length;
      expect((await webhook(ref)).statusCode).toBe(200);
      expect((await auditActions()).length).toBe(before);

      // Level 3 follows the same road.
      expect((await post(s, "/kyc/3/start")).statusCode).toBe(201);
      provider.decide(provider.lastRef(), "approved");
      await webhook(provider.lastRef());
      expect(await levelOf(s)).toBe(3);
      const done = await post(s, "/kyc/3/start");
      expect(problem(done).code).toBe("KYC_ALREADY_VERIFIED");
    });

    it("keeps the level after a rejection and lets the customer try again", async () => {
      const s = await level1();
      await post(s, "/kyc/2/start");
      const ref = provider.lastRef();
      provider.decide(ref, "rejected", "DOCUMENT_UNREADABLE");
      await webhook(ref);
      expect(await levelOf(s)).toBe(1);
      const cases = (await get(s, "/kyc")).json<{
        cases: { status: string; reasonCode: string | null }[];
      }>();
      expect(cases.cases.find((c) => c.reasonCode === "DOCUMENT_UNREADABLE")).toMatchObject({
        status: "rejected",
      });
      expect((await post(s, "/kyc/2/start")).statusCode).toBe(201);
    });

    it("is decided by the poller when no webhook arrives", async () => {
      const s = await level1();
      await post(s, "/kyc/2/start");
      const kyc = t.app.get(KycService);
      expect(await kyc.pollPending()).toBe(1);
      expect(await levelOf(s)).toBe(1);
      provider.decide(provider.lastRef(), "approved");
      await kyc.pollPending();
      expect(await levelOf(s)).toBe(2);
      expect(await kyc.pollPending()).toBe(0);
    });

    it("expires a case the provider never accepted, and one that is never decided", async () => {
      const s = await level1();
      provider.unavailable();
      const res = await post(s, "/kyc/2/start");
      expect(res.statusCode).toBe(503);
      expect(problem(res).code).toBe("KYC_PROVIDER_UNAVAILABLE");
      provider.unavailable(false);
      expect((await post(s, "/kyc/2/start")).statusCode).toBe(201);

      await t.app.get(KycService).pollPending();
      t.clock.advance(31 * 24 * 60 * 60 * 1000);
      await t.app.get(KycService).pollPending();
      // (The session is long gone after 31 days, so read the rows directly.)
      const rows = await db.query<{ status: string; reason_code: string | null }>(
        "SELECT status, reason_code FROM kyc_cases WHERE level = 2 ORDER BY reason_code",
      );
      expect(rows.rows).toEqual([
        { status: "expired", reason_code: "PROVIDER_UNAVAILABLE" },
        { status: "expired", reason_code: "TIMEOUT" },
      ]);
    });

    it("only accepts the webhook with the shared secret", async () => {
      const s = await level1();
      await post(s, "/kyc/2/start");
      const ref = provider.lastRef();
      provider.decide(ref, "approved");
      expect((await webhook(ref, null)).statusCode).toBe(403);
      expect((await webhook(ref, "wrong-secret-0123456789")).statusCode).toBe(403);
      expect(await levelOf(s)).toBe(1);
      // An unknown reference gets the same answer as a known one.
      expect((await webhook("fake_unknown_reference")).statusCode).toBe(200);
    });

    it("does not exist without a configured secret", async () => {
      const bare = await createTestApp("public", { db });
      try {
        const res = await bare.inject({
          method: "POST",
          url: "/webhooks/kyc",
          headers: { "x-webhook-secret": SECRET },
          payload: { providerRef: "fake_whatever" },
        });
        expect(res.statusCode).toBe(404);
      } finally {
        await bare.close();
      }
    });
  });

  describe("limits", () => {
    it("are zero before identity and then come from the versioned table", async () => {
      const s = await signIn(t);
      expect((await get(s, "/me/limits")).json()).toEqual({
        level: 0,
        perTxMinor: "0",
        dailyTxMinor: "0",
        dailyWithdrawMinor: "0",
        effectiveFrom: null,
      });
      await verifyIdentity(s);
      expect((await get(s, "/me/limits")).json()).toMatchObject({
        level: 1,
        perTxMinor: null,
        dailyTxMinor: "50000000",
        dailyWithdrawMinor: "20000000",
      });
      // A newer row supersedes the old one once it is effective; the old row is never edited.
      await db.query(
        `INSERT INTO kyc_limits (level, daily_tx_minor, daily_withdraw_minor, effective_from)
         VALUES (1, '60000000', '25000000', '2026-06-03')`,
      );
      expect((await get(s, "/me/limits")).json<{ dailyTxMinor: string }>().dailyTxMinor).toBe(
        "50000000",
      );
      t.clock.advance(3 * 24 * 60 * 60 * 1000);
      expect((await get(s, "/me/limits")).json()).toMatchObject({
        dailyTxMinor: "60000000",
        dailyWithdrawMinor: "25000000",
      });
    });

    it("need a session", async () => {
      expect((await t.inject({ method: "GET", url: "/me/limits" })).statusCode).toBe(401);
      expect((await t.inject({ method: "GET", url: "/kyc" })).statusCode).toBe(401);
      expect((await t.inject({ method: "GET", url: "/bank-accounts" })).statusCode).toBe(401);
    });
  });

  describe("bank accounts", () => {
    const add = (s: SignedIn, value: string, key: string | null = newKey()) =>
      post(s, "/bank-accounts", { iban: value }, key);
    const live = async () =>
      Number(
        (
          await db.query<{ n: string }>(
            "SELECT count(*) AS n FROM bank_accounts WHERE deleted_at IS NULL",
          )
        ).rows[0]?.n,
      );

    it("needs a verified identity first", async () => {
      const s = await signIn(t);
      const res = await add(s, iban(1));
      expect(res.statusCode).toBe(403);
      expect(problem(res)).toMatchObject({ code: "KYC_REQUIRED", params: { required: 1 } });
      expect(bank.calls).toEqual([]);
    });

    it("adds an account whose owner is the verified name, shown masked", async () => {
      const s = await level1();
      const number = iban(1);
      const res = await add(s, number);
      expect(res.statusCode).toBe(201);
      const view = res.json<{
        id: string;
        iban: string;
        bankCode: string;
        bankName: string;
        ownerName: string;
      }>();
      expect(view).toMatchObject({
        bankCode: "054",
        bankName: "بانک پارسیان",
        ownerName: "علی رضایی",
      });
      expect(view.iban).toBe(`${number.slice(0, 4)}${"*".repeat(18)}${number.slice(-4)}`);
      expect(view.iban).not.toContain(number.slice(6, 20));

      const list = (await get(s, "/bank-accounts")).json<{ bankAccounts: { id: string }[] }>();
      expect(list.bankAccounts.map((a) => a.id)).toEqual([view.id]);
      const stored = (
        await db.query<{ iban: string; match_status: string }>(
          "SELECT iban, match_status FROM bank_accounts",
        )
      ).rows[0];
      expect(stored).toEqual({ iban: number, match_status: "matched" });
      expect(await auditActions()).toContain("bank_account.added");
      expect(JSON.stringify((await db.query("SELECT * FROM audit_log")).rows)).not.toContain(
        number,
      );
    });

    it("accepts spaces and Persian digits, and Arabic letter variants in the owner name", async () => {
      const s = await level1();
      const number = iban(1);
      bank.register(number, { ownerName: "رضايي   عَلي" });
      const spaced = number
        .replace(/(.{4})/g, "$1 ")
        .trim()
        .replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)] as string);
      const res = await add(s, spaced);
      expect(res.statusCode).toBe(201);
      expect(bank.calls).toEqual([number]);
    });

    it("refuses an IBAN with a wrong checksum, wrong shape or unknown bank without asking the bank", async () => {
      const s = await level1();
      const good = iban(1);
      const badSum = `${good.slice(0, 2)}${good.slice(2, 4) === "00" ? "01" : "00"}${good.slice(4)}`;
      const cases: [string, string][] = [
        [badSum, "checksum"],
        ["IR12", "shape"],
        ["DE89370400440532013000", "shape"],
        [ibanFromBban(`099${"0".repeat(18)}1`), "bank"],
      ];
      for (const [value, reason] of cases) {
        const res = await add(s, value);
        expect(res.statusCode).toBe(400);
        expect(problem(res)).toMatchObject({ code: "IBAN_INVALID", params: { reason } });
      }
      expect(bank.calls).toEqual([]);
      expect(await live()).toBe(0);
    });

    it("refuses an account that belongs to someone else, and stores nothing", async () => {
      const s = await level1();
      const res = await add(s, iban(9));
      expect(res.statusCode).toBe(422);
      expect(problem(res).code).toBe("BANK_OWNER_MISMATCH");
      expect(await live()).toBe(0);
      expect(await auditActions()).toContain("bank_account.rejected");
      // The stranger's name is neither stored nor logged.
      const logged = JSON.stringify((await db.query("SELECT * FROM audit_log")).rows);
      expect(logged).not.toContain("مریم");
      // A name with an extra word is not a match either.
      const extra = iban(1, "0105180021273555");
      bank.register(extra, { ownerName: "علی رضایی زاده" });
      expect(problem(await add(s, extra)).code).toBe("BANK_OWNER_MISMATCH");
    });

    it("refuses unknown and closed accounts", async () => {
      const s = await level1();
      const unknown = await add(s, iban(8));
      expect(unknown.statusCode).toBe(422);
      expect(problem(unknown)).toMatchObject({
        code: "IBAN_NOT_FOUND",
        params: { reason: "unknown" },
      });
      const closed = await add(s, iban(7));
      expect(problem(closed)).toMatchObject({
        code: "IBAN_NOT_FOUND",
        params: { reason: "inactive" },
      });
      expect(await live()).toBe(0);
    });

    it("refuses a duplicate and caps the number of accounts", async () => {
      const s = await level1();
      expect((await add(s, iban(1))).statusCode).toBe(201);
      const dup = await add(s, iban(1));
      expect(dup.statusCode).toBe(409);
      expect(problem(dup).code).toBe("BANK_ACCOUNT_EXISTS");
      for (let i = 1; i < 5; i++) {
        expect((await add(s, iban(1, `010518002127400${i}`))).statusCode).toBe(201);
      }
      const sixth = await add(s, iban(1, "0105180021273999"));
      expect(sixth.statusCode).toBe(409);
      expect(problem(sixth).code).toBe("BANK_ACCOUNT_LIMIT");
    });

    it("replays the stored response for the same idempotency key", async () => {
      const s = await level1();
      const key = newKey();
      const first = await add(s, iban(1), key);
      const second = await add(s, iban(1), key);
      expect(second.statusCode).toBe(201);
      expect(second.headers["idempotent-replayed"]).toBe("true");
      expect(second.json()).toEqual(first.json());
      expect(await live()).toBe(1);
    });

    it("answers 503 when the bank inquiry is down", async () => {
      const s = await level1();
      bank.unavailable();
      const res = await add(s, iban(1));
      expect(res.statusCode).toBe(503);
      expect(problem(res).code).toBe("KYC_PROVIDER_UNAVAILABLE");
      expect(await live()).toBe(0);
    });

    it("limits owner inquiries per hour", async () => {
      const s = await level1();
      for (let i = 0; i < 10; i++)
        await add(s, iban(8, `01051800212731${String(i).padStart(2, "0")}`));
      const res = await add(s, iban(1));
      expect(res.statusCode).toBe(429);
      expect(problem(res).code).toBe("RATE_LIMITED");
    });

    it("needs a step-up to remove an account, and only removes your own", async () => {
      const s = await level1();
      const id = (await add(s, iban(1))).json<{ id: string }>().id;

      const blocked = await del(s, `/bank-accounts/${id}`);
      expect(blocked.statusCode).toBe(401);
      expect(problem(blocked)).toMatchObject({
        code: "STEP_UP_REQUIRED",
        params: { purpose: "bank_account" },
      });

      // Another customer, even with a fresh step-up, gets "not found" for this id.
      identity.register(NID2, {
        mobileE164: "+989351112233",
        firstName: "سارا",
        lastName: "کریمی",
      });
      const other = await signIn(t, OTHER_PHONE);
      expect((await verifyIdentity(other, NID2)).statusCode).toBe(200);
      await stepUpWithOtp(other, "bank_account", "+989351112233");
      expect((await del(other, `/bank-accounts/${id}`)).statusCode).toBe(404);
      expect(await live()).toBe(1);

      await stepUpWithOtp(s, "bank_account");
      expect((await del(s, `/bank-accounts/${id}`)).statusCode).toBe(204);
      expect((await get(s, "/bank-accounts")).json()).toEqual({ bankAccounts: [] });
      expect((await del(s, `/bank-accounts/${id}`)).statusCode).toBe(404);
      expect(await auditActions()).toContain("bank_account.removed");
      // Soft delete: the row is still there for the audit trail, and the IBAN can be added again.
      expect(
        Number(
          (await db.query<{ n: string }>("SELECT count(*) AS n FROM bank_accounts")).rows[0]?.n,
        ),
      ).toBe(1);
      expect((await add(s, iban(1))).statusCode).toBe(201);
    });

    it("lists only the caller's own accounts", async () => {
      const s = await level1();
      await add(s, iban(1));
      identity.register(NID2, {
        mobileE164: "+989351112233",
        firstName: "سارا",
        lastName: "کریمی",
      });
      const other = await signIn(t, OTHER_PHONE);
      await verifyIdentity(other, NID2);
      expect((await get(other, "/bank-accounts")).json()).toEqual({ bankAccounts: [] });
      // A bank that says the account is Sara's lets Sara add it, and neither list shows the other's.
      bank.register(iban(1, "0105180021273222"), { ownerName: "کریمی سارا" });
      expect((await add(other, iban(1, "0105180021273222"))).statusCode).toBe(201);
      expect(
        (await get(s, "/bank-accounts")).json<{ bankAccounts: unknown[] }>().bankAccounts,
      ).toHaveLength(1);
    });
  });
});
