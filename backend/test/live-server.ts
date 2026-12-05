import "reflect-metadata";
import { appendFileSync } from "node:fs";
import { Pool } from "pg";
import { TopupPoller } from "../src/operations/topup/topup.poller";
import { SystemClock } from "../src/platform/clock/clock";
import { MemoryKv } from "../src/platform/kv/kv";
import { seedReference } from "../src/reference/seed-reference";
import { createTestApp } from "./app.e2e";
import { resetTestSchema, testDatabaseUrl, type PoolLike } from "./db";

/**
 * Both APIs on real sockets, with no Redis: rate limits, sessions and codes live in memory (shared by the two
 * listeners, as Redis is in production), the database is `DATABASE_URL_TEST` (WIPED at start, like every
 * integration test), the clock is real and the SMS "provider" appends `one-time code for +98...: 123456`
 * lines to `LIVE_SMS_LOG`, the same line the real server logs in development. It exists so the browser tests
 * (`client/e2e-live`, `admin/e2e-live`) can run on a machine without Docker; on Ubuntu they run against the
 * real server instead (`scripts/ubuntu-verify.sh`). For the staff panel, bootstrap a member against the same
 * database with `staff:create-superadmin` (use the fixed `ENCRYPTION_KEY` of `test/app.e2e.ts`).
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

  const kv = new MemoryKv(new SystemClock());
  const shared = { db: pool as unknown as PoolLike, realClock: true, kv };
  const port = Number(process.env.PORT ?? 4000);
  // The fake gateway's page and its way back are on this server.
  const t = await createTestApp("public", {
    ...shared,
    env: { LOG_LEVEL: "error", PSP_CALLBACK_BASE_URL: `http://localhost:${port}` },
  });
  const admin = await createTestApp("admin", { ...shared, env: { LOG_LEVEL: "error" } });
  const send = t.sms.sendOtp.bind(t.sms);
  t.sms.sendOtp = async (phone, code) => {
    appendFileSync(smsLog, `one-time code for ${phone}: ${code}\n`);
    await send(phone, code);
  };
  const adminPort = Number(process.env.ADMIN_PORT ?? 4001);
  await t.app.listen(port, "127.0.0.1");
  await admin.app.listen(adminPort, "127.0.0.1");
  // The harness runs as NODE_ENV=test, where the top-up worker does not start by itself.
  const worker = t.app.get(TopupPoller);
  setInterval(() => void worker.runOnce().catch((err) => console.error(err)), 1000);
  console.log(
    `live-server listening on http://localhost:${port} and (staff) http://localhost:${adminPort} (no Redis, test database)`,
  );
}

void main();
