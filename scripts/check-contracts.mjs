// Fails when the committed contracts differ from what the backend would generate now
// (DEVELOPMENT_PLAN.md D10). Snapshots the files, regenerates, and compares, so it works on a
// dirty tree too. Run: npm run contracts:check
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const files = [
  "packages/contracts/openapi.public.json",
  "packages/contracts/openapi.admin.json",
  "packages/contracts/src/public.ts",
  "packages/contracts/src/admin.ts",
];
const read = (f) => (existsSync(f) ? readFileSync(f, "utf8") : null);

const before = new Map(files.map((f) => [f, read(f)]));
execSync("npm run contracts", { stdio: "inherit" });

const drifted = files.filter((f) => before.get(f) !== read(f));
if (drifted.length > 0) {
  console.error(
    `\nContracts are out of date. Run \`npm run contracts\` and commit:\n  ${drifted.join("\n  ")}`,
  );
  process.exit(1);
}
console.log("Contracts are up to date.");
