import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { ownerDatabaseUrl } from "./db-url";

const BLOCK = /^-- >>> amin_app grants\r?\n([\s\S]*?)^-- <<< amin_app grants/gm;

/**
 * Re-applies the amin_app grants: migrations/0004_roles.sql (idempotent as a whole), then the block between
 * `-- >>> amin_app grants` and `-- <<< amin_app grants` of every later migration. Later migrations keep
 * their grants in that block (next to the tables they create), so this script stays complete without
 * anyone editing an already applied file. Use it after creating the role as a superuser on a machine where
 * the migrations ran first.
 */
async function main() {
  const dir = join(__dirname, "..", "migrations");
  const client = new Client({ connectionString: ownerDatabaseUrl() });
  await client.connect();
  try {
    await client.query(readFileSync(join(dir, "0004_roles.sql"), "utf8"));
    const role = await client.query("SELECT 1 FROM pg_roles WHERE rolname = 'amin_app'");
    if (role.rowCount === 0) throw new Error("role amin_app still does not exist");

    const later = readdirSync(dir)
      .filter((f) => f.endsWith(".sql") && f > "0004_roles.sql")
      .sort();
    for (const file of later) {
      for (const match of readFileSync(join(dir, file), "utf8").matchAll(BLOCK)) {
        await client.query(match[1] ?? "");
        console.log(`  grants from ${file}`);
      }
    }
    console.log("amin_app grants applied");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
