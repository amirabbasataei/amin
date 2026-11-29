import { Client, Pool } from "pg";
import { newPocket, newUserOwner, ensureAssets } from "../../test/fixtures";
import { resetTestSchema, testDatabaseUrl } from "../../test/db";
import { AuditService, GENESIS_HASH } from "../audit/audit.service";
import { LedgerService } from "../ledger/ledger.service";
import {
  AlreadyReversedError,
  InsufficientFundsError,
  NotReversibleError,
  TransactionNotFoundError,
} from "../ledger/ledger.rules";
import { OutboxService } from "../outbox/outbox.service";
import { FakeClock } from "../platform/clock/clock";
import { type Queryable, type TxPool, withTransaction } from "../platform/db/db";
import { InMemoryQueue, JobQueue } from "../platform/queue/queue";
import { ASSET_SEEDS, systemAccountSeeds } from "../reference/reference-data";
import { seedReference } from "../reference/seed-reference";

// Integration tests against a real Postgres (they WIPE DATABASE_URL_TEST, which must end in _test).
const url = testDatabaseUrl();
const d = url ? describe : describe.skip;

d("domain schema and ledger v2 (postgres)", () => {
  let pool: Pool;
  let ledger: LedgerService;
  let clock: FakeClock;
  let audit: AuditService;
  let queue: InMemoryQueue;
  let outbox: OutboxService;
  let n = 0;
  const key = () => `d-${Date.now()}-${n++}`;

  const balance = async (id: string) =>
    BigInt(
      (await pool.query<{ balance: string }>("SELECT balance FROM accounts WHERE id=$1", [id]))
        .rows[0]?.balance ?? "x",
    );
  async function pocket(): Promise<string> {
    return newPocket(pool, await newUserOwner(pool));
  }
  async function account(pocketId: string, asset = "rial", allowNegative = false) {
    return ledger.getOrCreateAccount(
      { pocketId, assetId: asset, state: "free" },
      { allowNegative },
    );
  }
  async function funded(amount: bigint): Promise<string> {
    const treasury = await account(await pocket(), "rial", true);
    const acc = await account(await pocket());
    await ledger.post({
      idempotencyKey: key(),
      type: "fund",
      entries: [
        { accountId: treasury, amount: -amount },
        { accountId: acc, amount },
      ],
    });
    return acc;
  }

  beforeAll(async () => {
    if (!url) throw new Error("unreachable");
    await resetTestSchema(url);
    pool = new Pool({ connectionString: url, max: 10 });
    clock = new FakeClock("2026-06-01T08:00:00.000Z");
    queue = new InMemoryQueue();
    ledger = new LedgerService(pool);
    audit = new AuditService(pool, clock);
    outbox = new OutboxService(pool, clock, queue);
    await ensureAssets(pool, ["rial", "usd", "gold"]);
  });
  afterAll(async () => {
    await pool?.end();
  });

  describe("postWithin", () => {
    it("rolls back with the caller", async () => {
      const a = await funded(1000n);
      const b = await account(await pocket());
      const k = key();
      await expect(
        withTransaction(pool, async (tx) => {
          await ledger.postWithin(tx, {
            idempotencyKey: k,
            type: "move",
            entries: [
              { accountId: a, amount: -400n },
              { accountId: b, amount: 400n },
            ],
          });
          throw new Error("caller changed its mind");
        }),
      ).rejects.toThrow("caller changed its mind");
      expect(await balance(a)).toBe(1000n);
      expect(await balance(b)).toBe(0n);
      expect(
        (await pool.query("SELECT 1 FROM ledger_transactions WHERE idempotency_key=$1", [k]))
          .rowCount,
      ).toBe(0);
    });

    it("commits with the caller, together with the caller's own rows", async () => {
      const a = await funded(1000n);
      const b = await account(await pocket());
      const ownerId = await newUserOwner(pool);
      const opKey = crypto.randomUUID();
      await withTransaction(pool, async (tx) => {
        const op = await tx.query<{ id: string }>(
          "INSERT INTO operations (owner_id, type, status, idempotency_key) VALUES ($1,'move','done',$2) RETURNING id",
          [ownerId, opKey],
        );
        await ledger.postWithin(tx, {
          idempotencyKey: `op:${op.rows[0]?.id}:move`,
          type: "move",
          entries: [
            { accountId: a, amount: -250n },
            { accountId: b, amount: 250n },
          ],
        });
        await outbox.enqueue(tx, "notify.move", { opId: op.rows[0]?.id });
      });
      expect(await balance(b)).toBe(250n);
      expect(
        (await pool.query("SELECT 1 FROM operations WHERE idempotency_key=$1", [opKey])).rowCount,
      ).toBe(1);
    });

    it("keeps the caller's transaction usable after a domain failure", async () => {
      const a = await funded(50n);
      const b = await account(await pocket());
      const survivor = await account(await pocket());
      await withTransaction(pool, async (tx) => {
        await expect(
          ledger.postWithin(tx, {
            idempotencyKey: key(),
            type: "move",
            entries: [
              { accountId: a, amount: -51n },
              { accountId: b, amount: 51n },
            ],
          }),
        ).rejects.toBeInstanceOf(InsufficientFundsError);
        // The transaction was not poisoned: a later posting in it still works.
        await ledger.postWithin(tx, {
          idempotencyKey: key(),
          type: "move",
          entries: [
            { accountId: a, amount: -10n },
            { accountId: survivor, amount: 10n },
          ],
        });
      });
      expect(await balance(a)).toBe(40n);
      expect(await balance(b)).toBe(0n);
      expect(await balance(survivor)).toBe(10n);
    });

    it("replays a key inside a transaction", async () => {
      const a = await funded(100n);
      const b = await account(await pocket());
      const input = {
        idempotencyKey: key(),
        type: "move",
        entries: [
          { accountId: a, amount: -30n },
          { accountId: b, amount: 30n },
        ],
      };
      const first = await ledger.post(input);
      const second = await withTransaction(pool, (tx) => ledger.postWithin(tx, input));
      expect(second).toEqual({ transactionId: first.transactionId, replayed: true });
      expect(await balance(a)).toBe(70n);
    });
  });

  describe("reverse", () => {
    it("posts the negated entries once and links them", async () => {
      const a = await funded(1000n);
      const b = await account(await pocket());
      const original = await ledger.post({
        idempotencyKey: key(),
        type: "move",
        entries: [
          { accountId: a, amount: -300n },
          { accountId: b, amount: 300n },
        ],
      });
      const rk = key();
      const rev = await ledger.reverse(original.transactionId, rk);
      expect(rev.replayed).toBe(false);
      expect(await balance(a)).toBe(1000n);
      expect(await balance(b)).toBe(0n);

      const row = await pool.query<{ reverses_id: string; type: string }>(
        "SELECT reverses_id, type FROM ledger_transactions WHERE id=$1",
        [rev.transactionId],
      );
      expect(row.rows[0]).toEqual({ reverses_id: original.transactionId, type: "reversal" });

      // Same key replays; a different key is refused, and so is reversing the reversal.
      expect(await ledger.reverse(original.transactionId, rk)).toEqual({
        transactionId: rev.transactionId,
        replayed: true,
      });
      await expect(ledger.reverse(original.transactionId, key())).rejects.toBeInstanceOf(
        AlreadyReversedError,
      );
      await expect(ledger.reverse(rev.transactionId, key())).rejects.toBeInstanceOf(
        NotReversibleError,
      );
      expect(await balance(a)).toBe(1000n);
    });

    it("lets only one of several concurrent reversals through", async () => {
      const a = await funded(1000n);
      const b = await account(await pocket());
      const original = await ledger.post({
        idempotencyKey: key(),
        type: "move",
        entries: [
          { accountId: a, amount: -100n },
          { accountId: b, amount: 100n },
        ],
      });
      const results = await Promise.allSettled(
        Array.from({ length: 6 }, () => ledger.reverse(original.transactionId, key())),
      );
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(await balance(a)).toBe(1000n);
    });

    it("fails with INSUFFICIENT_FUNDS when the money was already spent, and changes nothing", async () => {
      const a = await funded(500n);
      const b = await account(await pocket());
      const c = await account(await pocket());
      const original = await ledger.post({
        idempotencyKey: key(),
        type: "move",
        entries: [
          { accountId: a, amount: -500n },
          { accountId: b, amount: 500n },
        ],
      });
      await ledger.post({
        idempotencyKey: key(),
        type: "move",
        entries: [
          { accountId: b, amount: -500n },
          { accountId: c, amount: 500n },
        ],
      });
      await expect(ledger.reverse(original.transactionId, key())).rejects.toBeInstanceOf(
        InsufficientFundsError,
      );
      expect(await balance(c)).toBe(500n);
    });

    it("rejects an unknown transaction", async () => {
      await expect(ledger.reverse(crypto.randomUUID(), key())).rejects.toBeInstanceOf(
        TransactionNotFoundError,
      );
    });
  });

  describe("statement", () => {
    it("pages newest first with the balance after each entry", async () => {
      const treasury = await account(await pocket(), "rial", true);
      const acc = await account(await pocket());
      const amounts = [100n, 200n, -50n, 400n, -25n];
      for (const amt of amounts) {
        await ledger.post({
          idempotencyKey: key(),
          type: "move",
          entries: [
            { accountId: treasury, amount: -amt },
            { accountId: acc, amount: amt },
          ],
        });
      }
      const page1 = await ledger.statement(acc, null, 2);
      expect(page1.items.map((i) => i.amount)).toEqual(["-25", "400"]);
      expect(page1.items.map((i) => i.balanceAfter)).toEqual(["625", "650"]);
      expect(page1.nextCursor).not.toBeNull();

      const page2 = await ledger.statement(acc, page1.nextCursor, 2);
      expect(page2.items.map((i) => i.amount)).toEqual(["-50", "200"]);
      expect(page2.items.map((i) => i.balanceAfter)).toEqual(["250", "300"]);

      const page3 = await ledger.statement(acc, page2.nextCursor, 2);
      expect(page3.items.map((i) => i.balanceAfter)).toEqual(["100"]);
      expect(page3.nextCursor).toBeNull();
    });

    it("rejects a malformed cursor", async () => {
      await expect(ledger.statement(crypto.randomUUID(), "1; DROP TABLE x")).rejects.toThrow(
        /cursor/,
      );
    });
  });

  describe("accounts and lots", () => {
    it("getOrCreateAccount is idempotent and takes owner and kind from the pocket", async () => {
      const ownerId = await newUserOwner(pool);
      const p = await newPocket(pool, ownerId);
      const ids = await Promise.all(
        Array.from({ length: 5 }, () =>
          ledger.getOrCreateAccount({ pocketId: p, assetId: "usd", state: "free" }),
        ),
      );
      expect(new Set(ids).size).toBe(1);
      const row = await pool.query<{ owner_id: string; kind: string; allow_negative: boolean }>(
        "SELECT owner_id, kind, allow_negative FROM accounts WHERE id=$1",
        [ids[0]],
      );
      expect(row.rows[0]).toEqual({ owner_id: ownerId, kind: "customer", allow_negative: false });
    });

    it("rejects an unknown pocket or asset", async () => {
      await expect(
        ledger.getOrCreateAccount({
          pocketId: crypto.randomUUID(),
          assetId: "rial",
          state: "free",
        }),
      ).rejects.toThrow(/Pocket does not exist/);
      await expect(
        ledger.getOrCreateAccount({ pocketId: await pocket(), assetId: "nope", state: "free" }),
      ).rejects.toThrow(/Unknown asset/);
    });

    it("keeps one locked account per lot, so lots with different unlock dates coexist", async () => {
      const p = await pocket();
      const lotA = await ledger.getOrCreateLot(new Date("2026-09-01T00:00:00Z"));
      const lotB = await ledger.getOrCreateLot(new Date("2026-12-01T00:00:00Z"));
      expect(await ledger.getOrCreateLot(new Date("2026-09-01T00:00:00Z"))).toBe(lotA);

      const a = await ledger.getOrCreateAccount({
        pocketId: p,
        assetId: "gold",
        state: "locked",
        lotId: lotA,
      });
      const b = await ledger.getOrCreateAccount({
        pocketId: p,
        assetId: "gold",
        state: "locked",
        lotId: lotB,
      });
      expect(a).not.toBe(b);
      expect(
        await ledger.getOrCreateAccount({
          pocketId: p,
          assetId: "gold",
          state: "locked",
          lotId: lotA,
        }),
      ).toBe(a);

      // The database refuses a duplicate, including two accounts with no lot (NULLS NOT DISTINCT).
      await expect(
        pool.query(
          "INSERT INTO accounts (owner_id, pocket_id, asset_id, state, lot_id) SELECT owner_id, pocket_id, asset_id, state, lot_id FROM accounts WHERE id=$1",
          [a],
        ),
      ).rejects.toThrow(/accounts_identity_key/);
      const free = await account(p, "gold");
      await expect(
        pool.query(
          "INSERT INTO accounts (owner_id, pocket_id, asset_id, state) SELECT owner_id, pocket_id, asset_id, state FROM accounts WHERE id=$1",
          [free],
        ),
      ).rejects.toThrow(/accounts_identity_key/);
    });

    it("does not let an account claim an owner other than its pocket's", async () => {
      const p = await pocket();
      const stranger = await newUserOwner(pool);
      await expect(
        pool.query(
          "INSERT INTO accounts (owner_id, pocket_id, asset_id, state) VALUES ($1,$2,'rial','free')",
          [stranger, p],
        ),
      ).rejects.toThrow(/accounts_pocket_owner_fk/);
    });

    it("allows exactly one system owner", async () => {
      await pool.query("INSERT INTO owners (kind) VALUES ('system') ON CONFLICT DO NOTHING");
      await expect(pool.query("INSERT INTO owners (kind) VALUES ('system')")).rejects.toThrow(
        /owners_single_system_idx/,
      );
    });
  });

  describe("database role amin_app", () => {
    // Needs the role to exist and the test user to be allowed to SET ROLE to it (CI is a superuser). On a
    // machine without that the role checks are skipped with a warning; in CI they must run.
    let roleUsable = false;
    beforeAll(async () => {
      const c = new Client({ connectionString: url });
      await c.connect();
      try {
        await c.query("SET ROLE amin_app");
        roleUsable = true;
      } catch {
        roleUsable = false;
      } finally {
        await c.end();
      }
      if (!roleUsable && process.env.CI) throw new Error("amin_app role is required in CI");
      if (!roleUsable)
        console.warn("SKIPPED: amin_app role checks (role missing or SET ROLE not allowed)");
    });

    async function asApp<T>(fn: (c: Client) => Promise<T>): Promise<T> {
      const c = new Client({ connectionString: url });
      await c.connect();
      try {
        await c.query("SET ROLE amin_app");
        return await fn(c);
      } finally {
        await c.end();
      }
    }

    it("cannot UPDATE or DELETE ledger and audit rows, or TRUNCATE them", async () => {
      if (!roleUsable) return;
      const a = await funded(10n);
      expect(a).toBeTruthy();
      await audit.record({ actor: { kind: "system" }, action: "test.role" });
      await asApp(async (c) => {
        for (const sql of [
          "UPDATE ledger_entries SET amount = amount + 1",
          "DELETE FROM ledger_entries",
          "UPDATE ledger_transactions SET type = 'x'",
          "DELETE FROM ledger_transactions",
          "UPDATE audit_log SET action = 'x'",
          "DELETE FROM audit_log",
          "TRUNCATE ledger_entries CASCADE",
          "TRUNCATE audit_log",
          "UPDATE accounts SET allow_negative = true",
          "DELETE FROM accounts",
          "UPDATE asset_rules SET min_kyc = 1",
          "UPDATE fee_schedules SET pct_bp = 0",
          "UPDATE kyc_limits SET daily_tx_minor = 0",
          "DELETE FROM outbox",
        ]) {
          await expect(c.query(sql)).rejects.toThrow(/permission denied/);
        }
      });
    });

    it("can still do what the app needs: read, append, and change balances", async () => {
      if (!roleUsable) return;
      const a = await funded(10n);
      await asApp(async (c) => {
        expect((await c.query("SELECT 1 FROM ledger_entries LIMIT 1")).rowCount).toBe(1);
        await c.query("UPDATE accounts SET balance = balance WHERE id = $1", [a]);
        await c.query("SELECT id FROM accounts WHERE id = $1 FOR UPDATE", [a]);
      });
      // The whole service works as the app role, end to end.
      const asAppPool = new Pool({ connectionString: url, max: 1 });
      asAppPool.on("connect", (client) => void client.query("SET ROLE amin_app"));
      try {
        const appLedger = new LedgerService(asAppPool);
        const b = await account(await pocket());
        await appLedger.post({
          idempotencyKey: key(),
          type: "move",
          entries: [
            { accountId: a, amount: -4n },
            { accountId: b, amount: 4n },
          ],
        });
        await new AuditService(asAppPool, clock).record({ actor: { kind: "system" }, action: "x" });
        await new OutboxService(asAppPool, clock, queue).relayOnce();
      } finally {
        await asAppPool.end();
      }
    });

    it("is still blocked by the triggers when the owner connects (second lock)", async () => {
      await funded(5n);
      await audit.record({ actor: { kind: "system" }, action: "test.trigger" });
      await expect(pool.query("UPDATE ledger_entries SET amount = amount + 1")).rejects.toThrow(
        /append-only/,
      );
      await expect(pool.query("TRUNCATE ledger_entries CASCADE")).rejects.toThrow(/append-only/);
      await expect(pool.query("UPDATE audit_log SET action = 'x'")).rejects.toThrow(/append-only/);
      await expect(pool.query("TRUNCATE audit_log")).rejects.toThrow(/append-only/);
    });
  });

  describe("audit log", () => {
    beforeEach(async () => {
      // A clean chain for each test: the owner may disable the guard trigger in a test database only.
      await pool.query("ALTER TABLE audit_log DISABLE TRIGGER USER");
      await pool.query("DELETE FROM audit_log");
      await pool.query("ALTER TABLE audit_log ENABLE TRIGGER USER");
    });

    const rec = (action: string, extra: object = {}) =>
      audit.record({ actor: { kind: "user", id: "u1" }, action, ...extra });

    it("chains rows from the genesis hash and verifies", async () => {
      const first = await rec("a.one", { target: { kind: "pocket", id: "p1" }, after: { x: 1 } });
      await rec("a.two");
      const third = await rec("a.three", { before: { x: 1 }, after: { x: 2 } });
      const rows = await pool.query<{ prev_hash: string; hash: string }>(
        "SELECT prev_hash, hash FROM audit_log ORDER BY seq",
      );
      expect(rows.rows[0]?.prev_hash).toBe(GENESIS_HASH);
      expect(rows.rows[1]?.prev_hash).toBe(first.hash);
      expect(await audit.verifyChain()).toEqual({ ok: true, rows: 3, head: third.hash });
    });

    it("verifies an empty log", async () => {
      expect(await audit.verifyChain()).toEqual({ ok: true, rows: 0, head: GENESIS_HASH });
    });

    it("detects an edited row", async () => {
      await rec("a.one");
      await rec("a.two", { after: { amount: "100" } });
      await rec("a.three");
      await tamper("UPDATE audit_log SET after = '{\"amount\":\"1\"}' WHERE action = 'a.two'");
      const res = await audit.verifyChain();
      expect(res.ok).toBe(false);
      expect(res).toMatchObject({ ok: false, reason: "hash", rows: 1 });
    });

    it("detects a removed row", async () => {
      await rec("a.one");
      await rec("a.two");
      await rec("a.three");
      await tamper("DELETE FROM audit_log WHERE action = 'a.two'");
      expect(await audit.verifyChain()).toMatchObject({ ok: false, reason: "prev_hash", rows: 1 });
    });

    it("detects a row rewritten together with its own hash", async () => {
      await rec("a.one");
      const two = await rec("a.two");
      await rec("a.three");
      // An attacker recomputes the edited row's hash; the next row's prev_hash still points at the old one.
      await tamper(
        `UPDATE audit_log SET action = 'a.forged', hash = '${"f".repeat(64)}' WHERE hash = '${two.hash}'`,
      );
      expect(await audit.verifyChain()).toMatchObject({ ok: false, reason: "hash" });
    });

    it("redacts sensitive keys before storing", async () => {
      await rec("user.update", {
        before: { phone: "+989121234567", profile: { nationalId: "0012345678", city: "Tehran" } },
        after: { iban: "IR000000000000000000000000", list: [{ otpCode: "123456" }] },
      });
      const row = await pool.query<{ before: unknown; after: unknown }>(
        "SELECT before, after FROM audit_log",
      );
      expect(row.rows[0]?.before).toEqual({
        phone: "[redacted]",
        profile: { nationalId: "[redacted]", city: "Tehran" },
      });
      expect(row.rows[0]?.after).toEqual({ iban: "[redacted]", list: [{ otpCode: "[redacted]" }] });
      expect((await audit.verifyChain()).ok).toBe(true);
    });

    it("keeps a single chain under concurrent writers", async () => {
      await Promise.all(Array.from({ length: 25 }, (_, i) => rec(`c.${i}`)));
      expect(await audit.verifyChain()).toMatchObject({ ok: true, rows: 25 });
    });

    it("rolls back with the caller's transaction", async () => {
      await rec("a.keep");
      await expect(
        withTransaction(pool, async (tx) => {
          await audit.record({ actor: { kind: "system" }, action: "a.lost" }, tx);
          throw new Error("abort");
        }),
      ).rejects.toThrow("abort");
      expect((await pool.query("SELECT 1 FROM audit_log")).rowCount).toBe(1);
      expect((await audit.verifyChain()).ok).toBe(true);
    });

    async function tamper(sql: string): Promise<void> {
      await pool.query("ALTER TABLE audit_log DISABLE TRIGGER USER");
      try {
        await pool.query(sql);
      } finally {
        await pool.query("ALTER TABLE audit_log ENABLE TRIGGER USER");
      }
    }
  });

  describe("outbox", () => {
    beforeEach(async () => {
      await pool.query("TRUNCATE outbox");
      queue.jobs.length = 0;
    });

    it("exists only if the writing transaction commits", async () => {
      await expect(
        withTransaction(pool, async (tx) => {
          await outbox.enqueue(tx, "sms.send", { to: "x" });
          throw new Error("abort");
        }),
      ).rejects.toThrow("abort");
      expect(await outbox.relayOnce()).toBe(0);

      await withTransaction(pool, (tx) => outbox.enqueue(tx, "sms.send", { to: "x" }));
      expect(await outbox.relayOnce()).toBe(1);
      expect(queue.jobs).toHaveLength(1);
      expect(queue.jobs[0]).toMatchObject({ queue: "outbox", name: "sms.send", data: { to: "x" } });
    });

    it("publishes each row once, in order, and not again", async () => {
      for (let i = 0; i < 5; i++) await outbox.enqueue(pool, "t", { i });
      expect(await outbox.relayOnce(3)).toBe(3);
      expect(await outbox.relayOnce(3)).toBe(2);
      expect(await outbox.relayOnce(3)).toBe(0);
      expect(queue.jobs.map((j) => (j.data as { i: number }).i)).toEqual([0, 1, 2, 3, 4]);
      expect((await pool.query("SELECT 1 FROM outbox WHERE published_at IS NULL")).rowCount).toBe(
        0,
      );
    });

    it("publishes exactly once when relays run concurrently", async () => {
      for (let i = 0; i < 40; i++) await outbox.enqueue(pool, "t", { i });
      const ran = await Promise.all(Array.from({ length: 6 }, () => outbox.relayOnce(7)));
      // Whatever is left after the first wave is picked up by further passes.
      let rest = 0;
      for (let k = 0; k < 10; k++) rest += await outbox.relayOnce(7);
      expect(ran.reduce((a, b) => a + b, 0) + rest).toBe(40);
      const ids = queue.jobs.map((j) => (j.data as { i: number }).i).sort((a, b) => a - b);
      expect(ids).toEqual(Array.from({ length: 40 }, (_, i) => i));
    });

    it("leaves rows unpublished when the queue is down, and retries them", async () => {
      await outbox.enqueue(pool, "t", { i: 1 });
      const failing = new (class extends JobQueue {
        add(): Promise<void> {
          return Promise.reject(new Error("redis down"));
        }
      })();
      const broken = new OutboxService(pool, clock, failing);
      await expect(broken.relayOnce()).rejects.toThrow("redis down");
      expect((await pool.query("SELECT 1 FROM outbox WHERE published_at IS NULL")).rowCount).toBe(
        1,
      );
      expect(await outbox.relayOnce()).toBe(1);
    });

    it("does not queue a job twice when a crash lands between queueing and commit", async () => {
      await outbox.enqueue(pool, "t", { i: 1 });
      // First attempt: the job is queued, then the transaction fails before it commits.
      const crashing = new OutboxService(
        {
          query: pool.query.bind(pool) as TxPool["query"],
          connect: async () => {
            const c = await pool.connect();
            return {
              query: ((text: string, values?: unknown[]) =>
                text.startsWith("UPDATE outbox")
                  ? Promise.reject(new Error("crash before commit"))
                  : c.query(text, values)) as Queryable["query"],
              release: () => c.release(),
            };
          },
        },
        clock,
        queue,
      );
      await expect(crashing.relayOnce()).rejects.toThrow("crash before commit");
      expect(queue.jobs).toHaveLength(1);
      // Second attempt publishes the same row again, and the queue's job id dedupes it.
      expect(await outbox.relayOnce()).toBe(1);
      expect(queue.jobs).toHaveLength(1);
    });
  });

  describe("withTransaction", () => {
    it("commits on success and rolls back on error", async () => {
      await pool.query("CREATE TABLE IF NOT EXISTS tx_probe (v int)");
      await withTransaction(pool, (tx) => tx.query("INSERT INTO tx_probe VALUES (1)"));
      await expect(
        withTransaction(pool, async (tx) => {
          await tx.query("INSERT INTO tx_probe VALUES (2)");
          throw new Error("boom");
        }),
      ).rejects.toThrow("boom");
      const rows = await pool.query<{ v: number }>("SELECT v FROM tx_probe ORDER BY v");
      expect(rows.rows.map((r) => r.v)).toEqual([1]);
    });

    it("runs at the requested isolation level", async () => {
      const level = await withTransaction(
        pool,
        async (tx) =>
          (await tx.query<{ transaction_isolation: string }>("SHOW transaction_isolation")).rows[0]
            ?.transaction_isolation,
        { isolation: "SERIALIZABLE" },
      );
      expect(level).toBe("serializable");
    });

    it("retries a serialization failure and gives the right answer", async () => {
      await pool.query("CREATE TABLE IF NOT EXISTS ser_probe (id serial PRIMARY KEY, who text)");
      await pool.query("TRUNCATE ser_probe");
      // Write skew: both read "empty" then both insert. Serializable lets only one win; the loser retries,
      // sees the other's row, and inserts nothing. Under READ COMMITTED both would insert.
      let arrived = 0;
      let release: () => void = () => undefined;
      const gate = new Promise<void>((r) => (release = r));
      const claim = (who: string) =>
        withTransaction(
          pool,
          async (tx) => {
            const seen = await tx.query("SELECT 1 FROM ser_probe");
            if (arrived < 2) {
              arrived++;
              if (arrived === 2) release();
              await gate;
            }
            if (seen.rowCount === 0)
              await tx.query("INSERT INTO ser_probe (who) VALUES ($1)", [who]);
          },
          { isolation: "SERIALIZABLE" },
        );
      await Promise.all([claim("a"), claim("b")]);
      expect((await pool.query("SELECT 1 FROM ser_probe")).rowCount).toBe(1);
    });
  });

  describe("reference data", () => {
    it("seeds the catalog and system accounts, flags placeholders, and is idempotent", async () => {
      await resetTestSchema(url ?? "");
      const first = await seedReference(pool);
      expect(first.assets).toBe(ASSET_SEEDS.length);
      expect(first.kycLimits).toBe(3);
      expect(first.systemAccounts).toBe(
        systemAccountSeeds().reduce((sum, s) => sum + s.assets.length, 0),
      );

      const second = await seedReference(pool);
      expect(second).toEqual({
        assets: 0,
        rules: 0,
        fees: 0,
        kycLimits: 0,
        systemPockets: 0,
        systemAccounts: 0,
      });

      const count = async (sql: string) =>
        Number((await pool.query<{ n: string }>(sql)).rows[0]?.n);
      expect(await count("SELECT count(*) n FROM asset_rules WHERE NOT placeholder")).toBe(0);
      expect(await count("SELECT count(*) n FROM fee_schedules WHERE NOT placeholder")).toBe(0);
      expect(await count("SELECT count(*) n FROM kyc_limits WHERE NOT placeholder")).toBe(0);
      expect(await count("SELECT count(*) n FROM users")).toBe(0);
      expect(await count("SELECT count(*) n FROM owners WHERE kind <> 'system'")).toBe(0);
      expect(await count("SELECT count(*) n FROM accounts WHERE kind <> 'system'")).toBe(0);
      expect(await count("SELECT count(*) n FROM accounts WHERE balance <> 0")).toBe(0);

      const decimals = await pool.query<{ id: string; decimals: number }>(
        "SELECT id, decimals FROM assets WHERE id IN ('rial','usd','gold','btc','eth')",
      );
      expect(Object.fromEntries(decimals.rows.map((r) => [r.id, r.decimals]))).toEqual({
        rial: 0,
        usd: 2,
        gold: 3,
        btc: 8,
        eth: 6,
      });
      const limit = await pool.query<{ daily_withdraw_minor: string }>(
        "SELECT daily_withdraw_minor FROM kyc_limits WHERE level = 3",
      );
      expect(limit.rows[0]?.daily_withdraw_minor).toBe("2000000000");

      // The platform accounts exist and the PSP side may go negative while the payout buffer may not.
      const flags = await pool.query<{ code: string; allow_negative: boolean }>(
        `SELECT p.code, a.allow_negative FROM accounts a JOIN pockets p ON p.id = a.pocket_id
         WHERE a.asset_id = 'rial' AND p.code IN ('psp_clearing','payout_in_flight')`,
      );
      expect(Object.fromEntries(flags.rows.map((r) => [r.code, r.allow_negative]))).toEqual({
        psp_clearing: true,
        payout_in_flight: false,
      });
    });
  });
});
