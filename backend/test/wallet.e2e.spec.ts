import { Pool } from "pg";
import { LedgerService } from "../src/ledger/ledger.service";
import { generateTxRef, normalizeTxRef, TX_REF_PATTERN } from "../src/ledger/tx-ref";
import { DomainError } from "../src/platform/errors/domain-error";
import { PolicyService } from "../src/policy/policy.service";
import { seedReference } from "../src/reference/seed-reference";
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
interface ActionBody {
  action: string;
  allowed: boolean;
  reason: { code: string; params: Record<string, unknown> } | null;
}
interface PocketBody {
  id: string;
  kind: string;
  code: string | null;
  name: string;
  color: string | null;
  goalMinor: string | null;
  lockedUntil: string | null;
  valueMinor: string | null;
  complete: boolean;
  allowedActions: ActionBody[];
}
interface WalletBody {
  totals: {
    totalMinor: string;
    withdrawableMinor: string;
    givingMinor: string;
    complete: boolean;
  };
  holdings: {
    id: string;
    pocketId: string;
    assetId: string;
    state: string;
    amountMinor: string;
    valueMinor: string | null;
    allowedActions: ActionBody[];
  }[];
}
interface TxBody {
  ref: string;
  type: string;
  createdAt: string;
  entries: { pocketId: string; assetId: string; state: string; amountMinor: string }[];
}

const dbUrl = testDatabaseUrl();
const withDb = dbUrl ? describe : describe.skip;

const E164 = "+989121234567";
const OTHER_PHONE = "09351112233";
const LOCK_UNTIL = "2026-12-01T00:00:00.000Z";

describe("transaction references", () => {
  it("are KF- plus ten unambiguous characters and do not repeat", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const ref = generateTxRef();
      expect(ref).toMatch(TX_REF_PATTERN);
      expect(ref).not.toMatch(/[ILOU]/);
      seen.add(ref);
    }
    expect(seen.size).toBe(2000);
  });

  it("are read the way a person types them", () => {
    const ref = "KF-7H2K9QXM4B";
    expect(normalizeTxRef(ref)).toBe(ref);
    expect(normalizeTxRef("kf 7h2k 9qxm 4b")).toBe(ref);
    expect(normalizeTxRef("KF7H2K9QXM4B")).toBe(ref);
    expect(normalizeTxRef("KF-0O1IL2K9QX")).toBe("KF-001112K9QX");
    expect(normalizeTxRef("7H2K9QXM4B")).toBeNull();
    expect(normalizeTxRef("KF-SHORT")).toBeNull();
    expect(normalizeTxRef("KF-7H2K9QXM4U")).toBeNull();
  });
});

withDb("wallet, pockets and transactions (postgres)", () => {
  let db: TransactionalDb;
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
    t = await createTestApp("public", { db });
    ledger = t.app.get(LedgerService);
  });
  afterEach(async () => {
    await t.close();
    await db.rollback();
  });

  const get = (s: SignedIn, url: string) => t.inject({ method: "GET", url, headers: cookieOf(s) });
  const send = (
    method: "POST" | "PATCH",
    s: SignedIn,
    url: string,
    payload: unknown,
    key: string | null = newKey(),
  ) =>
    t.inject({
      method,
      url,
      headers: { ...s.headers, ...(key ? { "idempotency-key": key } : {}) },
      payload: payload as object,
    });
  const problem = (res: { json: <T>() => T }) => res.json<ProblemBody>();

  async function ownerOf(s: SignedIn): Promise<string> {
    const r = await db.query<{ id: string }>(
      "SELECT id FROM owners WHERE kind = 'user' AND ref_id = $1",
      [s.user.id],
    );
    return r.rows[0]?.id as string;
  }
  async function pocketOf(s: SignedIn, code: string): Promise<string> {
    const r = await db.query<{ id: string }>(
      "SELECT id FROM pockets WHERE owner_id = $1 AND code = $2",
      [await ownerOf(s), code],
    );
    return r.rows[0]?.id as string;
  }
  const setLevel = (s: SignedIn, level: number) =>
    db.query("UPDATE users SET kyc_level = $2 WHERE id = $1", [s.user.id, level]);

  /** Moves `amount` of `assetId` from the platform's suspense account into the customer's pocket. */
  async function fund(s: SignedIn, assetId: string, amount: bigint, pocketCode = "main") {
    const pocketId = await pocketOf(s, pocketCode);
    const to = await ledger.getOrCreateAccount({ pocketId, assetId, state: "free" });
    const from = (
      await db.query<{ id: string }>(
        `SELECT a.id FROM accounts a JOIN pockets p ON p.id = a.pocket_id
          WHERE p.code = 'suspense' AND a.asset_id = $1 AND a.state = 'free'`,
        [assetId],
      )
    ).rows[0]?.id as string;
    return ledger.post({
      idempotencyKey: newKey(),
      type: "test_funding",
      entries: [
        { accountId: from, amount: -amount },
        { accountId: to, amount },
      ],
    });
  }

  async function stepUpWithOtp(s: SignedIn, purpose: string) {
    t.clock.advance(61_000);
    expect((await send("POST", s, "/auth/step-up/otp/request", { purpose })).statusCode).toBe(202);
    const code = t.sms.lastCode(E164);
    expect((await send("POST", s, "/auth/step-up/otp", { purpose, code }, null)).statusCode).toBe(
      200,
    );
  }

  const goal = async (s: SignedIn, name = "سفر") => {
    const res = await send("POST", s, "/pockets", { name, goalMinor: "5000000" });
    expect(res.statusCode).toBe(201);
    return res.json<PocketBody>();
  };

  describe("authentication and the catalog", () => {
    it("answers 401 to every route without a session", async () => {
      for (const url of [
        "/assets",
        "/wallet",
        "/pockets",
        "/transactions",
        "/transactions/KF-7H2K9QXM4B",
      ]) {
        const res = await t.inject({ method: "GET", url });
        expect(res.statusCode).toBe(401);
      }
    });

    it("lists the assets with decimals and rules, no prices", async () => {
      const s = await signIn(t);
      const res = await get(s, "/assets");
      expect(res.statusCode).toBe(200);
      const { assets } = res.json<{
        assets: { id: string; decimals: number; rules: { minKyc: number } }[];
      }>();
      const byId = Object.fromEntries(assets.map((a) => [a.id, a]));
      expect(byId.rial?.decimals).toBe(0);
      expect(byId.gold?.decimals).toBe(3);
      expect(byId.usd?.rules.minKyc).toBe(2);
      expect(JSON.stringify(assets)).not.toMatch(/price/i);
    });
  });

  describe("pockets", () => {
    it("gives a new customer the default pockets, in order, once", async () => {
      const s = await signIn(t);
      const first = (await get(s, "/pockets")).json<{ pockets: PocketBody[] }>().pockets;
      expect(first.map((p) => p.code)).toEqual([
        "main",
        "amian",
        "qatreh",
        "fgold",
        "ffixed",
        "finfl",
      ]);
      expect(first.every((p) => p.kind === "system")).toBe(true);

      t.clock.advance(120_000);
      await signIn(t); // the same number signs in again
      const again = (await get(s, "/pockets")).json<{ pockets: PocketBody[] }>().pockets;
      expect(again.map((p) => p.id)).toEqual(first.map((p) => p.id));
    });

    it("never shows another customer's pockets (IDOR)", async () => {
      const a = await signIn(t);
      const b = await signIn(t, OTHER_PHONE);
      const mine = (await get(a, "/pockets")).json<{ pockets: PocketBody[] }>().pockets;
      const theirs = (await get(b, "/pockets")).json<{ pockets: PocketBody[] }>().pockets;
      const ids = new Set(mine.map((p) => p.id));
      expect(theirs.some((p) => ids.has(p.id))).toBe(false);
    });

    it("creates a goal pocket, replays it for the same key and rejects a bad body", async () => {
      const s = await signIn(t);
      const key = newKey();
      const res = await send(
        "POST",
        s,
        "/pockets",
        { name: "  سفر   شمال ", goalMinor: "5000000" },
        key,
      );
      expect(res.statusCode).toBe(201);
      const created = res.json<PocketBody>();
      expect(created).toMatchObject({
        kind: "goal",
        name: "سفر شمال",
        goalMinor: "5000000",
        lockedUntil: null,
        color: "firoozeh",
      });
      expect(created.allowedActions.map((a) => [a.action, a.allowed])).toEqual([
        ["move", false], // level 0: identity not verified yet
        ["lock", false],
        ["edit", true],
      ]);

      const replay = await send(
        "POST",
        s,
        "/pockets",
        { name: "  سفر   شمال ", goalMinor: "5000000" },
        key,
      );
      expect(replay.statusCode).toBe(201);
      expect(replay.headers["idempotent-replayed"]).toBe("true");
      expect(replay.json<PocketBody>().id).toBe(created.id);
      const list = (await get(s, "/pockets")).json<{ pockets: PocketBody[] }>().pockets;
      expect(list.filter((p) => p.kind === "goal")).toHaveLength(1);

      const reused = await send("POST", s, "/pockets", { name: "other" }, key);
      expect(reused.statusCode).toBe(409);
      expect(problem(reused).code).toBe("IDEMPOTENCY_KEY_REUSED");

      for (const bad of [
        {},
        { name: "" },
        { name: "x", goalMinor: "0" },
        { name: "x", goalMinor: "1.5" },
        { name: "x", goalMinor: 5 },
        { name: "x", color: "BAD COLOR" },
      ]) {
        const res2 = await send("POST", s, "/pockets", bad);
        expect(res2.statusCode).toBe(400);
        expect(problem(res2).code).toBe("VALIDATION");
      }
      expect((await send("POST", s, "/pockets", { name: "x" }, null)).statusCode).toBe(400);
    });

    it("limits the number of goal pockets", async () => {
      const s = await signIn(t);
      const owner = await ownerOf(s);
      await db.query(
        `INSERT INTO pockets (owner_id, kind, product, name)
         SELECT $1, 'goal', 'kif', 'g' || n FROM generate_series(1, 30) n`,
        [owner],
      );
      const res = await send("POST", s, "/pockets", { name: "one too many" });
      expect(res.statusCode).toBe(409);
      expect(problem(res)).toMatchObject({ code: "POCKET_LIMIT", params: { max: 30 } });
    });

    it("renames a goal pocket, removes its goal, and refuses the main pocket and strangers", async () => {
      const s = await signIn(t);
      const p = await goal(s);
      const res = await send("PATCH", s, `/pockets/${p.id}`, {
        name: "ماشین",
        color: "plum",
        goalMinor: null,
      });
      expect(res.statusCode).toBe(200);
      expect(res.json<PocketBody>()).toMatchObject({
        name: "ماشین",
        color: "plum",
        goalMinor: null,
      });

      const key = newKey();
      const first = await send("PATCH", s, `/pockets/${p.id}`, { name: "الف" }, key);
      const replay = await send("PATCH", s, `/pockets/${p.id}`, { name: "الف" }, key);
      expect(replay.headers["idempotent-replayed"]).toBe("true");
      expect(replay.json()).toEqual(first.json());

      expect((await send("PATCH", s, `/pockets/${p.id}`, {})).statusCode).toBe(400);
      expect((await send("PATCH", s, `/pockets/${p.id}`, { name: "" })).statusCode).toBe(400);
      expect((await send("PATCH", s, "/pockets/not-a-uuid", { name: "x" })).statusCode).toBe(400);

      const main = await pocketOf(s, "main");
      const system = await send("PATCH", s, `/pockets/${main}`, { name: "هک" });
      expect(system.statusCode).toBe(403);
      expect(problem(system)).toMatchObject({
        code: "ASSET_RULE",
        params: { reason: "pocket_kind" },
      });

      const other = await signIn(t, OTHER_PHONE);
      const stranger = await send("PATCH", other, `/pockets/${p.id}`, { name: "دزدی" });
      expect(stranger.statusCode).toBe(404);
      const own = (await get(s, "/pockets"))
        .json<{ pockets: PocketBody[] }>()
        .pockets.find((x) => x.id === p.id);
      expect(own?.name).toBe("الف");
    });

    it("audits creation, edit and lock", async () => {
      const s = await signIn(t);
      await setLevel(s, 1);
      const p = await goal(s);
      await send("PATCH", s, `/pockets/${p.id}`, { name: "الف" });
      await stepUpWithOtp(s, "pocket_lock");
      await send("POST", s, `/pockets/${p.id}/lock`, { until: LOCK_UNTIL });
      const rows = await db.query<{ action: string }>(
        "SELECT action FROM audit_log WHERE action LIKE 'pocket.%' ORDER BY seq",
      );
      expect(rows.rows.map((r) => r.action)).toEqual([
        "pocket.created",
        "pocket.updated",
        "pocket.locked",
      ]);
    });
  });

  describe("locking a pocket", () => {
    it("needs step-up, and the answer says so before anything else is looked at", async () => {
      const s = await signIn(t);
      await setLevel(s, 1);
      const p = await goal(s);
      const res = await send("POST", s, `/pockets/${p.id}/lock`, { until: LOCK_UNTIL });
      expect(res.statusCode).toBe(401);
      expect(problem(res)).toMatchObject({
        code: "STEP_UP_REQUIRED",
        params: { purpose: "pocket_lock" },
      });
      // Not even a stranger's id gets further than the step-up.
      const stranger = await send("POST", s, "/pockets/00000000-0000-4000-8000-000000000000/lock", {
        until: LOCK_UNTIL,
      });
      expect(problem(stranger).code).toBe("STEP_UP_REQUIRED");
    });

    it("locks until the date, shows it in the wallet and never gets shorter", async () => {
      const s = await signIn(t);
      await setLevel(s, 1);
      const p = await goal(s);
      await stepUpWithOtp(s, "pocket_lock");

      const key = newKey();
      const res = await send("POST", s, `/pockets/${p.id}/lock`, { until: LOCK_UNTIL }, key);
      expect(res.statusCode).toBe(200);
      expect(res.json<PocketBody>().lockedUntil).toBe(LOCK_UNTIL);
      const replay = await send("POST", s, `/pockets/${p.id}/lock`, { until: LOCK_UNTIL }, key);
      expect(replay.headers["idempotent-replayed"]).toBe("true");

      const view = (await get(s, "/pockets"))
        .json<{ pockets: PocketBody[] }>()
        .pockets.find((x) => x.id === p.id);
      expect(view?.lockedUntil).toBe(LOCK_UNTIL);
      const move = view?.allowedActions.find((a) => a.action === "move");
      expect(move).toEqual({
        action: "move",
        allowed: false,
        reason: { code: "POCKET_LOCKED", params: { until: LOCK_UNTIL } },
      });

      // A shorter or equal lock is refused and the original stays.
      const shorter = await send("POST", s, `/pockets/${p.id}/lock`, {
        until: "2026-09-01T00:00:00.000Z",
      });
      expect(shorter.statusCode).toBe(403);
      expect(problem(shorter)).toMatchObject({
        code: "POCKET_LOCKED",
        params: { until: LOCK_UNTIL },
      });
      // A later one extends it.
      const longer = await send("POST", s, `/pockets/${p.id}/lock`, {
        until: "2027-01-01T00:00:00.000Z",
      });
      expect(longer.json<PocketBody>().lockedUntil).toBe("2027-01-01T00:00:00.000Z");
    });

    it("rejects dates in the past or absurdly far away, system pockets, unverified customers and strangers", async () => {
      const s = await signIn(t);
      const p = await goal(s);
      await stepUpWithOtp(s, "pocket_lock");

      const unverified = await send("POST", s, `/pockets/${p.id}/lock`, { until: LOCK_UNTIL });
      expect(problem(unverified)).toMatchObject({
        code: "KYC_REQUIRED",
        params: { required: 1, current: 0 },
      });

      await setLevel(s, 1);
      for (const until of ["2026-05-01T00:00:00.000Z", "2060-01-01T00:00:00.000Z"]) {
        const res = await send("POST", s, `/pockets/${p.id}/lock`, { until });
        expect(res.statusCode).toBe(400);
        expect(problem(res).code).toBe("VALIDATION");
      }
      expect(
        (await send("POST", s, `/pockets/${p.id}/lock`, { until: "tomorrow" })).statusCode,
      ).toBe(400);
      expect((await send("POST", s, `/pockets/${p.id}/lock`, {})).statusCode).toBe(400);

      const main = await pocketOf(s, "main");
      const system = await send("POST", s, `/pockets/${main}/lock`, { until: LOCK_UNTIL });
      expect(problem(system)).toMatchObject({
        code: "ASSET_RULE",
        params: { reason: "pocket_kind" },
      });
    });

    it("answers 404 for someone else's pocket once the caller has passed step-up", async () => {
      const a = await signIn(t);
      const p = await goal(a);
      t.clock.advance(120_000);
      const b = await signIn(t, OTHER_PHONE);
      await setLevel(b, 1);
      t.clock.advance(61_000);
      expect(
        (await send("POST", b, "/auth/step-up/otp/request", { purpose: "pocket_lock" })).statusCode,
      ).toBe(202);
      const code = t.sms.lastCode("+989351112233");
      expect(
        (await send("POST", b, "/auth/step-up/otp", { purpose: "pocket_lock", code }, null))
          .statusCode,
      ).toBe(200);
      const res = await send("POST", b, `/pockets/${p.id}/lock`, { until: LOCK_UNTIL });
      expect(res.statusCode).toBe(404);
      const still = (await get(a, "/pockets"))
        .json<{ pockets: PocketBody[] }>()
        .pockets.find((x) => x.id === p.id);
      expect(still?.lockedUntil).toBeNull();
    });

    it("rejects a move with POCKET_LOCKED {until} while locked, and allows it after the date (server clock)", async () => {
      const s = await signIn(t);
      await setLevel(s, 1);
      const p = await goal(s);
      await fund(s, "rial", 5_000_000n, "main");
      const owner = await ownerOf(s);
      const goalAccount = await ledger.getOrCreateAccount({
        pocketId: p.id,
        assetId: "rial",
        state: "free",
      });
      await db.query("UPDATE accounts SET balance = 3000000 WHERE id = $1", [goalAccount]);
      await stepUpWithOtp(s, "pocket_lock");
      expect(
        (await send("POST", s, `/pockets/${p.id}/lock`, { until: LOCK_UNTIL })).statusCode,
      ).toBe(200);

      const policy = t.app.get(PolicyService);
      const intent = {
        op: "move" as const,
        assetId: "rial",
        amountMinor: 1_000n,
        holding: {
          pocketId: p.id,
          assetId: "rial",
          state: "free" as const,
          availableMinor: 3_000_000n,
        },
      };
      let ctx = await policy.loadContext(s.user.id, owner);
      let error: unknown;
      try {
        policy.require(ctx, intent);
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(DomainError);
      expect(error).toMatchObject({ code: "POCKET_LOCKED", params: { until: LOCK_UNTIL } });

      t.clock.set("2026-12-01T00:00:01.000Z");
      ctx = await policy.loadContext(s.user.id, owner);
      expect(policy.evaluate(ctx, intent)).toEqual({ ok: true });
    });
  });

  describe("wallet", () => {
    it("is empty for a new customer", async () => {
      const s = await signIn(t);
      const res = await get(s, "/wallet");
      expect(res.statusCode).toBe(200);
      expect(res.json<WalletBody>()).toEqual({
        totals: {
          assetId: "rial",
          totalMinor: "0",
          withdrawableMinor: "0",
          givingMinor: "0",
          complete: true,
        },
        holdings: [],
      });
      expect(res.headers["cache-control"]).toMatch(/no-store/);
    });

    it("totals rial on the server and says when a holding has no price", async () => {
      const s = await signIn(t);
      await setLevel(s, 2);
      await fund(s, "rial", 7_000_000n);
      let wallet = (await get(s, "/wallet")).json<WalletBody>();
      expect(wallet.totals).toMatchObject({
        totalMinor: "7000000",
        withdrawableMinor: "7000000",
        complete: true,
      });
      expect(wallet.holdings).toHaveLength(1);
      expect(wallet.holdings[0]).toMatchObject({
        assetId: "rial",
        state: "free",
        amountMinor: "7000000",
        valueMinor: "7000000",
      });

      await fund(s, "gold", 2_500n, "fgold");
      wallet = (await get(s, "/wallet")).json<WalletBody>();
      const gold = wallet.holdings.find((h) => h.assetId === "gold");
      expect(gold).toMatchObject({ amountMinor: "2500", valueMinor: null });
      expect(wallet.totals).toMatchObject({ totalMinor: "7000000", complete: false });
    });

    it("offers allowedActions with reasons, from KYC, banks and rules", async () => {
      const s = await signIn(t);
      await fund(s, "rial", 7_000_000n);
      const level0 = (await get(s, "/wallet")).json<WalletBody>().holdings[0];
      expect(level0?.allowedActions.every((a) => a.reason?.code === "KYC_REQUIRED")).toBe(true);

      await setLevel(s, 1);
      const level1 = (await get(s, "/wallet")).json<WalletBody>().holdings[0];
      const by = Object.fromEntries((level1?.allowedActions ?? []).map((a) => [a.action, a]));
      expect(by.move?.allowed).toBe(true);
      expect(by.pay?.allowed).toBe(true);
      expect(by.withdraw).toMatchObject({ allowed: false, reason: { code: "BANK_UNVERIFIED" } });
    });

    it("keeps funds in a locked pocket out of withdrawable", async () => {
      const s = await signIn(t);
      await setLevel(s, 1);
      const p = await goal(s);
      const account = await ledger.getOrCreateAccount({
        pocketId: p.id,
        assetId: "rial",
        state: "free",
      });
      await fund(s, "rial", 4_000_000n);
      await db.query("UPDATE accounts SET balance = 2000000 WHERE id = $1", [account]);
      await db.query("UPDATE pockets SET locked_until = '2026-12-01' WHERE id = $1", [p.id]);
      const wallet = (await get(s, "/wallet")).json<WalletBody>();
      expect(wallet.totals).toMatchObject({ totalMinor: "6000000", withdrawableMinor: "4000000" });
      const lockedHolding = wallet.holdings.find((h) => h.pocketId === p.id);
      expect(lockedHolding?.allowedActions.find((a) => a.action === "move")?.reason?.code).toBe(
        "POCKET_LOCKED",
      );
    });

    it("values each pocket and never mixes in someone else's holdings (IDOR)", async () => {
      const a = await signIn(t);
      await fund(a, "rial", 1_000_000n);
      t.clock.advance(120_000);
      const b = await signIn(t, OTHER_PHONE);
      await fund(b, "rial", 9_000_000n);

      const aWallet = (await get(a, "/wallet")).json<WalletBody>();
      const bWallet = (await get(b, "/wallet")).json<WalletBody>();
      expect(aWallet.totals.totalMinor).toBe("1000000");
      expect(bWallet.totals.totalMinor).toBe("9000000");
      const aIds = new Set(aWallet.holdings.map((h) => h.id));
      expect(bWallet.holdings.some((h) => aIds.has(h.id))).toBe(false);

      const aMain = (await get(a, "/pockets"))
        .json<{ pockets: PocketBody[] }>()
        .pockets.find((p) => p.code === "main");
      expect(aMain).toMatchObject({ valueMinor: "1000000", complete: true });
    });
  });

  describe("daily usage (Tehran day)", () => {
    it("sums today's operations only and ignores failed ones", async () => {
      const s = await signIn(t);
      await setLevel(s, 2);
      const owner = await ownerOf(s);
      // The fake clock is 2026-06-01T08:00Z = 11:30 in Tehran; that Tehran day began at 2026-05-31T20:30Z.
      const insert = (type: string, status: string, amount: string, at: string) =>
        db.query(
          `INSERT INTO operations (owner_id, type, status, idempotency_key, amount_rial_minor, created_at)
           VALUES ($1, $2, $3, gen_random_uuid(), $4, $5)`,
          [owner, type, status, amount, at],
        );
      await insert("topup", "succeeded", "30000000", "2026-06-01T05:00:00Z");
      await insert("pay", "done", "1000000", "2026-05-31T20:31:00Z"); // 00:01 Tehran: today
      await insert("pay", "done", "999000000", "2026-05-31T20:29:00Z"); // 23:59 yesterday in Tehran
      await insert("pay", "failed", "888000000", "2026-06-01T06:00:00Z");
      await insert("withdraw", "done", "5000000", "2026-06-01T06:00:00Z");
      await insert("move", "done", "777000000", "2026-06-01T06:00:00Z");

      const ctx = await t.app.get(PolicyService).loadContext(s.user.id, owner);
      expect(ctx.usedToday).toEqual({ txMinor: 31_000_000n, withdrawMinor: 5_000_000n });
      expect(ctx.kycLevel).toBe(2);
      expect(ctx.limits.dailyTxMinor).toBe(500_000_000n);

      // A new Tehran day starts at 00:00 local: the counters reset by themselves.
      t.clock.set("2026-06-01T20:31:00.000Z");
      const next = await t.app.get(PolicyService).loadContext(s.user.id, owner);
      expect(next.usedToday).toEqual({ txMinor: 0n, withdrawMinor: 0n });
    });

    it("reads outages from the feature flags", async () => {
      const s = await signIn(t);
      const owner = await ownerOf(s);
      await db.query(
        "INSERT INTO feature_flags (key, enabled) VALUES ('amian.down', true), ('qatreh.down', false)",
      );
      const ctx = await t.app.get(PolicyService).loadContext(s.user.id, owner);
      expect([...ctx.productOutages]).toEqual(["amian"]);
    });
  });

  describe("transactions", () => {
    it("lists the customer's own entries with a KF- reference, newest first", async () => {
      const s = await signIn(t);
      expect((await get(s, "/transactions")).json()).toEqual({ items: [], nextCursor: null });
      await fund(s, "rial", 7_000_000n);
      const res = await get(s, "/transactions");
      expect(res.statusCode).toBe(200);
      const { items, nextCursor } = res.json<{ items: TxBody[]; nextCursor: string | null }>();
      expect(nextCursor).toBeNull();
      expect(items).toHaveLength(1);
      const [tx] = items;
      expect(tx?.ref).toMatch(TX_REF_PATTERN);
      expect(tx?.type).toBe("test_funding");
      // Only the customer's side: the platform's debit is not shown.
      expect(tx?.entries).toEqual([
        {
          pocketId: await pocketOf(s, "main"),
          assetId: "rial",
          state: "free",
          amountMinor: "7000000",
        },
      ]);
    });

    it("fetches one by reference, however it is typed, and 404s for strangers and junk", async () => {
      const a = await signIn(t);
      await fund(a, "rial", 7_000_000n);
      const ref = (await get(a, "/transactions")).json<{ items: TxBody[] }>().items[0]
        ?.ref as string;

      const exact = await get(a, `/transactions/${ref}`);
      expect(exact.statusCode).toBe(200);
      expect(exact.json<TxBody>().ref).toBe(ref);
      const typed = await get(a, `/transactions/${ref.toLowerCase().replace("-", "")}`);
      expect(typed.json<TxBody>().ref).toBe(ref);

      t.clock.advance(120_000);
      const b = await signIn(t, OTHER_PHONE);
      const stranger = await get(b, `/transactions/${ref}`);
      expect(stranger.statusCode).toBe(404);
      expect(problem(stranger).code).toBe("NOT_FOUND");
      expect((await get(a, "/transactions/KF-ZZZZZZZZZZ")).statusCode).toBe(404);
      expect((await get(a, "/transactions/garbage")).statusCode).toBe(404);
      expect((await get(b, "/transactions")).json<{ items: TxBody[] }>().items).toEqual([]);
    });

    it("pages with a cursor without skipping or repeating", async () => {
      const s = await signIn(t);
      const made: string[] = [];
      for (let i = 1; i <= 5; i++) {
        await fund(s, "rial", BigInt(i) * 1_000n);
      }
      const seen: string[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < 5; page++) {
        const res: { items: TxBody[]; nextCursor: string | null } = (
          await get(
            s,
            `/transactions?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
          )
        ).json();
        seen.push(...res.items.map((x) => x.ref));
        made.push(String(res.items.length));
        cursor = res.nextCursor;
        if (!cursor) break;
      }
      expect(made).toEqual(["2", "2", "1"]);
      expect(new Set(seen).size).toBe(5);
    });

    it("filters by asset, pocket, type and time, and validates the query", async () => {
      const s = await signIn(t);
      await setLevel(s, 2);
      await fund(s, "rial", 7_000_000n, "main");
      await fund(s, "gold", 2_500n, "fgold");

      const ids = async (qs: string) =>
        (await get(s, `/transactions?${qs}`))
          .json<{ items: TxBody[] }>()
          .items.map((i) => i.entries[0]?.assetId);
      expect(await ids("assetId=gold")).toEqual(["gold"]);
      expect(await ids(`pocketId=${await pocketOf(s, "main")}`)).toEqual(["rial"]);
      expect(await ids("type=nothing")).toEqual([]);
      expect(await ids("type=test_funding")).toHaveLength(2);
      expect(await ids("from=2099-01-01T00:00:00.000Z")).toEqual([]);
      expect(await ids("to=2000-01-01T00:00:00.000Z")).toEqual([]);

      for (const bad of ["limit=0", "limit=1000", "limit=abc", "pocketId=nope", "from=yesterday"]) {
        const res = await get(s, `/transactions?${bad}`);
        expect(res.statusCode).toBe(400);
        expect(problem(res).code).toBe("VALIDATION");
      }
      const cursor = await get(s, "/transactions?cursor=garbage");
      expect(cursor.statusCode).toBe(400);
      expect(problem(cursor).code).toBe("BAD_REQUEST");
      // Another customer's pocket id yields nothing, not an error that confirms it exists.
      const other = await signIn(t, OTHER_PHONE);
      expect(
        (await get(other, `/transactions?pocketId=${await pocketOf(s, "main")}`)).json<{
          items: TxBody[];
        }>().items,
      ).toEqual([]);
    });

    it("keeps one reference per ledger transaction, also across an idempotent replay", async () => {
      const s = await signIn(t);
      const key = newKey();
      const pocketId = await pocketOf(s, "main");
      const to = await ledger.getOrCreateAccount({ pocketId, assetId: "rial", state: "free" });
      const from = (
        await db.query<{ id: string }>(
          `SELECT a.id FROM accounts a JOIN pockets p ON p.id = a.pocket_id
            WHERE p.code = 'suspense' AND a.asset_id = 'rial'`,
        )
      ).rows[0]?.id as string;
      const input = {
        idempotencyKey: key,
        type: "test_funding",
        entries: [
          { accountId: from, amount: -5n },
          { accountId: to, amount: 5n },
        ],
      };
      const first = await ledger.post(input);
      const second = await ledger.post(input);
      expect(second).toEqual({ transactionId: first.transactionId, replayed: true });
      const refs = await db.query<{ ref: string }>(
        "SELECT ref FROM ledger_transactions WHERE idempotency_key = $1",
        [key],
      );
      expect(refs.rows).toHaveLength(1);
      expect(refs.rows[0]?.ref).toMatch(TX_REF_PATTERN);
    });
  });
});
