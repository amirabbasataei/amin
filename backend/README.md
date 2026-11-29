# Amin backend

NestJS (Fastify adapter) + Postgres. Design decisions and the list of client logic that moves here are in `../FRONTEND_AUDIT_PLAN.md`.

## Setup

Requires Node 24+ (see `../.nvmrc`) and Postgres 17. This package is an npm workspace: run `npm install` once at the repo root (see `../README.md`). Redis (Memurai on Windows) is needed for `REDIS_URL` and the BullMQ spike (`npm run spike:bullmq`), but not by the app yet. On Mac/Linux, `docker compose up -d` starts both; on Windows Server, install Postgres natively (Docker isn't practical there). Create two databases, `amin` and `amin_test`, and put both URLs in `.env`.

```
cp .env.example .env
docker compose up -d   # optional, skip if Postgres is installed natively
npm run migrate
npm run start:dev      # http://localhost:4000/health
npm test               # unit tests, plus ledger integration tests when DATABASE_URL_TEST is set
npm run typecheck
```

The integration tests (`src/ledger/ledger.service.int.spec.ts`) **wipe** the database named by `DATABASE_URL_TEST` on every run and refuse to run unless its name ends in `_test`. They cover idempotent replay and races, overdrafts, deadlock-free opposing transfers, and the database-level balance and append-only triggers.

## Layout

- `src/ledger/`: double-entry ledger. `LedgerService.post()` is the **only** code allowed to change balances. Amounts are `bigint` minor units and travel as decimal strings. Idempotency keys are a unique column; reusing a key with a different body is an error. `ledger.rules.ts` holds the pure checks, which are unit tested.
- `migrations/`: forward-only SQL, applied in name order by `npm run migrate`. The ledger tables are append-only and a deferred trigger rejects unbalanced transactions as a second line of defence.
- `src/auth/`: stubs (501) for OTP and session endpoints.
- `src/config/env.ts`: validated environment, fails fast at boot.

## Not built yet

Sessions (Redis), OTP delivery, WebAuthn, the OpenAPI document, an error filter that maps ledger errors to problem+json, wallet read endpoints, quotes, PSP callbacks, and the rules engine port of `check()`.
