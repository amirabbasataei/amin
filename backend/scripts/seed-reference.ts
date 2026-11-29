import { Pool } from "pg";
import { seedReference } from "../src/reference/seed-reference";
import { ownerDatabaseUrl } from "./db-url";

// Loads assets, rules, fee schedules, KYC limits and the system accounts. Idempotent; creates no users.
async function main() {
  const pool = new Pool({ connectionString: ownerDatabaseUrl(), max: 2 });
  try {
    const summary = await seedReference(pool);
    console.log("reference data loaded (counts are rows newly inserted):", summary);
    console.log("All values are placeholders (placeholder = true) until the PRD sets them.");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
