import "reflect-metadata";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { Pool } from "pg";
import { AuditService } from "../src/audit/audit.service";
import { SystemClock } from "../src/platform/clock/clock";
import { PasswordService, passwordProblem } from "../src/staff/password.service";
import { ownerDatabaseUrl } from "./db-url";

/**
 * Creates a super_admin. This is the only way to bootstrap the first staff account (DEVELOPMENT_PLAN.md
 * Phase 7): staff are otherwise created by a super_admin through the API. Run it on the server, as the
 * database owner (`DATABASE_URL_MIGRATE`), and enrol the authenticator at the first sign-in.
 *
 *   npm run staff:create-superadmin -w amin-backend            interactive (the password is not echoed)
 *
 * Non-interactive, for scripts/ubuntu-verify.sh and CI only (refused when NODE_ENV=production, and there
 * is no default account anywhere):
 *
 *   STAFF_BOOTSTRAP_PASSWORD=... npm run staff:create-superadmin -w amin-backend -- \
 *     --login someone@example.org --name "Some One" --password-from-env
 *
 * The password follows the same policy as the API. Every run is written to the audit log.
 */

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

function ask(question: string, hidden = false): Promise<string> {
  const muted = { on: false };
  const output = new Writable({
    write(chunk: Buffer, _enc, cb) {
      if (!muted.on) process.stdout.write(chunk);
      cb();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    process.stdout.write(question);
    muted.on = hidden;
    rl.question("", (answer) => {
      muted.on = false;
      if (hidden) process.stdout.write("\n");
      rl.close();
      resolve(answer);
    });
  });
}

async function main() {
  const passwordFromEnv = process.argv.includes("--password-from-env");
  if (passwordFromEnv && process.env.NODE_ENV === "production") {
    throw new Error(
      "--password-from-env is refused when NODE_ENV=production: use the interactive prompt",
    );
  }

  const login = (arg("login") ?? (await ask("Login (an email address): "))).trim().toLowerCase();
  const fullName = (arg("name") ?? (await ask("Full name: "))).trim();
  if (login.length < 3 || login.length > 120)
    throw new Error("The login must be 3 to 120 characters");
  if (!fullName) throw new Error("The full name is required");

  let password: string;
  if (passwordFromEnv) {
    password = process.env.STAFF_BOOTSTRAP_PASSWORD ?? "";
    if (!password) throw new Error("STAFF_BOOTSTRAP_PASSWORD is empty");
  } else {
    password = await ask("Password (12 or more characters): ", true);
    if (password !== (await ask("Repeat the password: ", true)))
      throw new Error("The passwords differ");
  }
  const problem = passwordProblem(password, { login, fullName });
  if (problem) throw new Error(`The password is not acceptable (${problem})`);

  const pool = new Pool({ connectionString: ownerDatabaseUrl(), max: 2 });
  try {
    const hash = await new PasswordService().hash(password);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO staff_users (login, full_name, role_id, password_hash, must_change_password, created_at, updated_at)
         VALUES ($1, $2, 'super_admin', $3, false, now(), now())
         ON CONFLICT (login) DO NOTHING
         RETURNING id`,
        [login, fullName, hash],
      );
      const id = inserted.rows[0]?.id;
      if (!id) throw new Error(`A staff member with the login ${login} already exists`);
      await new AuditService(pool, new SystemClock()).record(
        {
          actor: { kind: "system" },
          action: "staff.superadmin_bootstrapped",
          target: { kind: "staff", id },
          after: { login, roleId: "super_admin" },
        },
        client,
      );
      await client.query("COMMIT");
      console.log(`Created super_admin ${login} (${id}).`);
      console.log(
        "Sign in on the admin app: you will set up the authenticator and get your recovery codes then.",
      );
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
