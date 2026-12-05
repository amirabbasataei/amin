# Amin backend

NestJS (Fastify adapter) + Postgres. Design decisions and the list of client logic that moves here are in `../FRONTEND_AUDIT_PLAN.md`.

## Setup

Requires Node 24+ (see `../.nvmrc`) and Postgres 17. This package is an npm workspace: run `npm install` once at the repo root (see `../README.md`). Redis is needed at runtime (the rate limit keeps its counters there; BullMQ queues use it) and for the BullMQ spike (`npm run spike:bullmq`). It isn't installed on the Windows dev server; run it on Linux/Mac (or Memurai) and point `REDIS_URL` at it. On Mac/Linux, `docker compose up -d` starts both; on Windows Server, install Postgres natively (Docker isn't practical there). Create two databases, `amin` and `amin_test`, and put both URLs in `.env`.

```
cp .env.example .env
docker compose up -d   # optional, skip if Postgres is installed natively
npm run migrate
npm run seed:reference # assets, rules, fees, KYC limits, system accounts (placeholders; idempotent)
npm run staff:create-superadmin   # the first admin account (interactive; also set ENCRYPTION_KEY in .env first)
npm run start:dev      # public http://localhost:4000/health, admin http://127.0.0.1:4001/admin/health
npm test               # unit tests, plus ledger integration tests when DATABASE_URL_TEST is set
npm run typecheck
```

The integration tests (`src/ledger/ledger.service.int.spec.ts`) **wipe** the database named by `DATABASE_URL_TEST` on every run and refuse to run unless its name ends in `_test`. They cover idempotent replay and races, overdrafts, deadlock-free opposing transfers, and the database-level balance and append-only triggers.

### Database roles

Migrations and `seed:reference` run as the database owner (`DATABASE_URL_MIGRATE`, or `DATABASE_URL` when unset). The API should connect as the restricted `amin_app` role, which can only `SELECT`/`INSERT` on the ledger and audit tables. Once per environment, as a superuser: `CREATE ROLE amin_app NOLOGIN;` (if the migrating user cannot create roles), `npm run grant:app-role`, then `ALTER ROLE amin_app LOGIN PASSWORD '<from the secret store>';` and use that login in the API's `DATABASE_URL`. See `CLAUDE.md` (Domain).

## Layout

- `src/ledger/`: double-entry ledger. `LedgerService.post()` is the **only** code allowed to change balances. Amounts are `bigint` minor units and travel as decimal strings. Idempotency keys are a unique column; reusing a key with a different body is an error. `ledger.rules.ts` holds the pure checks, which are unit tested.
- `migrations/`: forward-only SQL, applied in name order by `npm run migrate`. The ledger tables are append-only and a deferred trigger rejects unbalanced transactions as a second line of defence.
- `src/audit/`, `src/outbox/`, `src/reference/`, `src/domain/`: hash-chained audit log, transactional outbox and relay, reference-data seed, and the module that bundles them with the ledger.
- `src/platform/`: problem+json errors, request ids and logging, clock (Tehran days), Redis, job queue, HTTP idempotency, CSRF and the OpenAPI builder (see `CLAUDE.md`).
- `src/public/`, `src/admin/`: the roots of the two listeners (public on `PORT`, admin on `ADMIN_PORT`).
- `test/`: the e2e harness (`fastify.inject` against the real apps) and Redis-backed specs.
- `src/identity/`: customer sign-in (one-time codes by SMS), sessions and `/me` (public app).
- `src/staff/`: staff sign-in (password + TOTP), roles and permissions, staff administration and the admin audit interceptor (admin app); `src/platform/crypto/` seals the TOTP secrets; `src/admin/ip-allowlist.ts` implements `ADMIN_ALLOWED_CIDRS`.
- `src/operations/topup/`, `src/integrations/psp/`: top-up through the payment gateway (Zarinpal adapter and the development fake), its callback and the worker that resolves pending payments (public app).
- `src/support/`: the staff view of customers (masked data, audited reveal, forced logout), read-only transaction lookup and customers' cases (admin app).
- `src/config/env.ts`: validated environment, fails fast at boot.

## Not built yet

Quotes, transfers, conversions, withdrawals and maker-checker (see `../DEVELOPMENT_PLAN.md`).
