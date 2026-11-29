import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { ownerDatabaseUrl } from "./db-url";

// Re-applies the amin_app grants (migrations/0004_roles.sql is idempotent). Use it after creating the role
// as a superuser on a machine where the migration could not, and after adding a table.
async function main() {
  const client = new Client({ connectionString: ownerDatabaseUrl() });
  await client.connect();
  try {
    await client.query(readFileSync(join(__dirname, "..", "migrations", "0004_roles.sql"), "utf8"));
    const role = await client.query("SELECT 1 FROM pg_roles WHERE rolname = 'amin_app'");
    if (role.rowCount === 0) throw new Error("role amin_app still does not exist");
    console.log("amin_app grants applied");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
