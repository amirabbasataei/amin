import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { LedgerService } from "../src/ledger/ledger.service";

/**
 * Verification only: moves a small rial amount from the platform's suspense account into a customer's main
 * pocket, through `LedgerService` like any posting, and prints the transaction reference.
 * `scripts/ubuntu-verify.sh` needs a real transaction to look up before top-ups exist (Phase 15).
 *
 * It is not part of the build (`test/` is excluded) and refuses to run outside development or against a
 * database that is not on this machine.
 *
 *   NODE_ENV=development npx tsx test/verify-fund.ts <userId>
 */
async function main() {
  const userId = process.argv[2];
  const url = process.env.DATABASE_URL;
  if (!userId || !url) throw new Error("usage: DATABASE_URL=... verify-fund.ts <userId>");
  const target = new URL(url);
  if (
    process.env.NODE_ENV !== "development" ||
    !["localhost", "127.0.0.1"].includes(target.hostname) ||
    !/^\/amin(_test)?$/.test(target.pathname)
  ) {
    throw new Error("verify-fund only runs in development, against the local amin database");
  }

  const pool = new Pool({ connectionString: url });
  try {
    const ledger = new LedgerService(pool);
    const pocket = await pool.query<{ id: string }>(
      `SELECT p.id FROM pockets p JOIN owners o ON o.id = p.owner_id
        WHERE o.kind = 'user' AND o.ref_id = $1 AND p.code = 'main'`,
      [userId],
    );
    const pocketId = pocket.rows[0]?.id;
    if (!pocketId) throw new Error("that customer has no main pocket");
    const to = await ledger.getOrCreateAccount({ pocketId, assetId: "rial", state: "free" });
    const from = await pool.query<{ id: string }>(
      `SELECT a.id FROM accounts a JOIN pockets p ON p.id = a.pocket_id JOIN owners o ON o.id = p.owner_id
        WHERE o.kind = 'system' AND p.code = 'suspense' AND a.asset_id = 'rial' AND a.state = 'free'`,
    );
    const suspense = from.rows[0]?.id;
    if (!suspense) throw new Error("no suspense account: run seed:reference");
    const posted = await ledger.post({
      idempotencyKey: `verify:${randomUUID()}`,
      type: "verify_funding",
      meta: { source: "scripts/ubuntu-verify.sh" },
      entries: [
        { accountId: suspense, amount: -1000n },
        { accountId: to, amount: 1000n },
      ],
    });
    const tx = await pool.query<{ ref: string }>(
      "SELECT ref FROM ledger_transactions WHERE id = $1",
      [posted.transactionId],
    );
    process.stdout.write(`${tx.rows[0]?.ref ?? ""}\n`);
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
