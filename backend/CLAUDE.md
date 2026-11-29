# CLAUDE.md (backend)

NestJS 11 (Fastify) + Postgres 17 for the Amin/Kif wallet. Setup and layout are in `README.md`. The decisions, and the list of client logic that must move here, are in `../FRONTEND_AUDIT_PLAN.md`; check it before adding an endpoint.

## Money rules (do not break)

- Only `LedgerService.post()` (`src/ledger/`) may change balances. Never `UPDATE accounts SET balance` anywhere else.
- Amounts are `bigint` minor units and cross the API and the database as decimal strings. Never use `number`, floats or `parseFloat` for money. Parse with `parseMinor`.
- Every mutation takes an idempotency key. The same key with a different body is an error, not a replay.
- The server is the only authority. The client never sends prices, balances, fees, KYC levels or timestamps that count; derive them server-side (quotes with a short expiry).
- Ledger tables are append-only and a deferred trigger checks that each transaction balances per asset. Don't weaken either; if a correction is needed, post a reversing transaction.

## Database

- Migrations in `migrations/` are forward-only. **Never edit an applied file**: add the next numbered one. Run with `npm run migrate`.
- Postgres runs natively on this Windows server (no Docker). `.env` holds real passwords: never commit, print or paste it.
- Integration tests **wipe** `DATABASE_URL_TEST` on every run. It must end in `_test`; never point it at `amin`.

## Verify before calling a change done

```
npm run typecheck && npm run lint && npm test && npm run build
```

This is an npm workspace (name `amin-backend`): the lockfile is at the repo root, and the full gate runs from the root. `no-non-null-assertion` is `warn` (5 legacy uses); don't add more.

Add a test for any ledger or rules change; the integration tests are the real check for locking and idempotency.

## Gotchas

- `tsconfig.build.json` sets `incremental: false` on purpose. `nest build` deletes `dist/` but not `.tsbuildinfo`, so incremental mode silently emits nothing on the second build.
- Jest runs in a sandbox: `process.loadEnvFile` doesn't reach its `process.env`. Read `.env` directly (see `ledger.service.int.spec.ts`).
- jest and `tsc` write progress to stderr, which PowerShell reports as an error. Run them via `cmd /c "... 2>&1"` and judge by the test summary.
- Domain errors (`InsufficientFundsError`, ...) carry a `code`. They aren't mapped to problem+json yet; add the filter before exposing them over HTTP.
