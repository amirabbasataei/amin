import "reflect-metadata";
import { appendFileSync } from "node:fs";
import { Pool } from "pg";
import { seedReference } from "../src/reference/seed-reference";
import { createTestApp } from "./app.e2e";
import { resetTestSchema, testDatabaseUrl, type PoolLike } from "./db";

/**
 * The public API on a real socket, with no Redis: rate limits, sessions and codes live in memory, the
 * database is `DATABASE_URL_TEST` (WIPED at start, like every integration test), the clock is real and the
 * SMS "provider" appends `one-time code for +98...: 123456` lines to `LIVE_SMS_LOG`, the same line the real
 * server logs in development. It exists so the browser tests (`client/e2e-live`) can run on a machine
 * without Docker; on Ubuntu they run against the real server instead (`scripts/ubuntu-verify.sh`).
 *
 *   npm run live-server -w amin-backend
 */
async function main() {
  const url = testDatabaseUrl();
  if (!url) throw new Error("DATABASE_URL_TEST is not set");
  const smsLog = process.env.LIVE_SMS_LOG;
  if (!smsLog) throw new Error("LIVE_SMS_LOG is not set");
  await resetTestSchema(url);
  const pool = new Pool({ connectionString: url });
  // Assets, limits and system pockets, so the wallet and KYC screens answer as a seeded environment does.
  await seedReference(pool);

  const t = await createTestApp("public", {
    db: pool as unknown as PoolLike,
    realClock: true,
    env: { LOG_LEVEL: "error" },
  });
  const send = t.sms.sendOtp.bind(t.sms);
  t.sms.sendOtp = async (phone, code) => {
    appendFileSync(smsLog, `one-time code for ${phone}: ${code}\n`);
    await send(phone, code);
  };
  const port = Number(process.env.PORT ?? 4000);
  await t.app.listen(port, "127.0.0.1");
  console.log(`live-server listening on http://localhost:${port} (no Redis, test database)`);
}

void main();
