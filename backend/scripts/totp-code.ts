import { totpCode } from "../src/staff/otp";

/**
 * Prints the current authenticator code for a base32 secret. For scripts/ubuntu-verify.sh, which plays
 * the part of the authenticator app against a live admin listener. Reads the secret from the first
 * argument or from stdin (preferred: arguments show in `ps`). Development tooling: it never touches a
 * database or a real account.
 */
async function main() {
  let secret = process.argv[2];
  if (!secret) {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
    secret = Buffer.concat(chunks).toString("utf8").trim();
  }
  if (!/^[A-Z2-7]{16,}$/i.test(secret)) throw new Error("expected a base32 secret");
  process.stdout.write(`${await totpCode(secret, Math.floor(Date.now() / 1000))}\n`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
