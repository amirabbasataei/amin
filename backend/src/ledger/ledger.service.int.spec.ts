import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { LedgerService } from "./ledger.service";
import { ensureAssets, newPocket, newUserOwner } from "../../test/fixtures";
import { IdempotencyConflictError, InsufficientFundsError, type PostInput } from "./ledger.rules";

// Integration tests against a real Postgres. They WIPE the target database, so the name must end in _test.
// (process.loadEnvFile doesn't reach Jest's sandboxed process.env, so read the file directly.)
function fromDotEnv(name: string): string | undefined {
  try {
    const line = readFileSync(join(__dirname, "..", "..", ".env"), "utf8")
      .split(/\r?\n/)
      .find((l) => l.startsWith(`${name}=`));
    return line?.slice(name.length + 1).trim();
  } catch {
    return undefined; // no .env: rely on the real environment
  }
}
const url = process.env.DATABASE_URL_TEST ?? fromDotEnv("DATABASE_URL_TEST");
const d = url ? describe : describe.skip;

d("LedgerService (postgres)", () => {
  let pool: Pool;
  let ledger: LedgerService;
  let n = 0;
  const key = () => `k-${Date.now()}-${n++}`;

  async function account(asset: string, opts: { allowNegative?: boolean } = {}): Promise<string> {
    const pocketId = await newPocket(pool, await newUserOwner(pool));
    return ledger.getOrCreateAccount({ pocketId, assetId: asset, state: "free" }, opts);
  }
  const balance = async (id: string) =>
    BigInt(
      (await pool.query<{ balance: string }>("SELECT balance FROM accounts WHERE id=$1", [id]))
        .rows[0]!.balance,
    );
  const transfer = (
    from: string,
    to: string,
    amount: bigint,
    idempotencyKey = key(),
  ): PostInput => ({
    idempotencyKey,
    type: "move",
    entries: [
      { accountId: from, amount: -amount },
      { accountId: to, amount },
    ],
  });
  async function funded(asset: string, amount: bigint): Promise<string> {
    const treasury = await account(asset, { allowNegative: true });
    const acc = await account(asset);
    await ledger.post(transfer(treasury, acc, amount));
    return acc;
  }

  beforeAll(async () => {
    if (!/_test$/.test(new URL(url!).pathname.slice(1)))
      throw new Error("DATABASE_URL_TEST must point at a *_test database");
    pool = new Pool({ connectionString: url, max: 20 });
    await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    const dir = join(__dirname, "..", "..", "migrations");
    for (const f of readdirSync(dir)
      .filter((x) => x.endsWith(".sql"))
      .sort()) {
      await pool.query(readFileSync(join(dir, f), "utf8"));
    }
    ledger = new LedgerService(pool);
    await ensureAssets(pool, ["rial"]);
  });
  afterAll(async () => {
    await pool?.end();
  });

  it("applies a balanced transfer", async () => {
    const a = await funded("rial", 1000n);
    const b = await account("rial");
    const res = await ledger.post(transfer(a, b, 300n));
    expect(res.replayed).toBe(false);
    expect(await balance(a)).toBe(700n);
    expect(await balance(b)).toBe(300n);
  });

  it("replays the same idempotency key without applying it twice", async () => {
    const a = await funded("rial", 1000n);
    const b = await account("rial");
    const input = transfer(a, b, 100n, "replay-key-" + key());
    const first = await ledger.post(input);
    const second = await ledger.post(input);
    expect(second.replayed).toBe(true);
    expect(second.transactionId).toBe(first.transactionId);
    expect(await balance(a)).toBe(900n);
  });

  it("rejects a reused key with a different body", async () => {
    const a = await funded("rial", 1000n);
    const b = await account("rial");
    const k = "conflict-" + key();
    await ledger.post(transfer(a, b, 100n, k));
    await expect(ledger.post(transfer(a, b, 200n, k))).rejects.toBeInstanceOf(
      IdempotencyConflictError,
    );
    expect(await balance(a)).toBe(900n);
  });

  it("rejects overdrafts and leaves no trace", async () => {
    const a = await funded("rial", 50n);
    const b = await account("rial");
    const k = "overdraft-" + key();
    await expect(ledger.post(transfer(a, b, 51n, k))).rejects.toBeInstanceOf(
      InsufficientFundsError,
    );
    expect(await balance(a)).toBe(50n);
    expect(await balance(b)).toBe(0n);
    const rows = await pool.query("SELECT 1 FROM ledger_transactions WHERE idempotency_key=$1", [
      k,
    ]);
    expect(rows.rowCount).toBe(0);
  });

  it("applies exactly once when the same key arrives concurrently", async () => {
    const a = await funded("rial", 1000n);
    const b = await account("rial");
    const input = transfer(a, b, 100n, "race-" + key());
    const results = await Promise.all(Array.from({ length: 8 }, () => ledger.post(input)));
    expect(results.filter((r) => !r.replayed)).toHaveLength(1);
    expect(await balance(a)).toBe(900n);
    expect(await balance(b)).toBe(100n);
  });

  it("survives opposing concurrent transfers without deadlock and conserves money", async () => {
    const a = await funded("rial", 10_000n);
    const b = await funded("rial", 10_000n);
    const jobs = Array.from({ length: 40 }, (_, i) =>
      i % 2 ? ledger.post(transfer(a, b, 7n)) : ledger.post(transfer(b, a, 11n)),
    );
    await Promise.all(jobs);
    expect((await balance(a)) + (await balance(b))).toBe(20_000n);
  });

  it("makes the database itself reject an unbalanced transaction", async () => {
    const a = await account("rial", { allowNegative: true });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const tx = await client.query<{ id: string }>(
        "INSERT INTO ledger_transactions (idempotency_key, request_hash, type) VALUES ($1,'h','t') RETURNING id",
        [key()],
      );
      await client.query(
        "INSERT INTO ledger_entries (transaction_id, account_id, amount) VALUES ($1,$2,5)",
        [tx.rows[0]!.id, a],
      );
      await expect(client.query("COMMIT")).rejects.toThrow(/not balanced/);
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
      client.release();
    }
  });

  it("keeps ledger rows append-only", async () => {
    const a = await funded("rial", 10n);
    expect(a).toBeTruthy();
    await expect(pool.query("UPDATE ledger_entries SET amount = amount + 1")).rejects.toThrow(
      /append-only/,
    );
    await expect(pool.query("DELETE FROM ledger_transactions")).rejects.toThrow(/append-only/);
  });
});
