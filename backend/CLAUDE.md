# CLAUDE.md (backend)

NestJS 11 (Fastify) + Postgres 17 for the Amin/Kif wallet. Setup and layout are in `README.md`. The decisions, and the list of client logic that must move here, are in `../FRONTEND_AUDIT_PLAN.md`; check it before adding an endpoint.

## Money rules (do not break)

- Only `LedgerService.post()` (`src/ledger/`) may change balances. Never `UPDATE accounts SET balance` anywhere else.
- Amounts are `bigint` minor units and cross the API and the database as decimal strings. Never use `number`, floats or `parseFloat` for money. Parse with `parseMinor`.
- Every mutation takes an idempotency key. The same key with a different body is an error, not a replay.
- The server is the only authority. The client never sends prices, balances, fees, KYC levels or timestamps that count; derive them server-side (quotes with a short expiry).
- Ledger tables are append-only and a deferred trigger checks that each transaction balances per asset. Don't weaken either; if a correction is needed, post a reversing transaction.

## Database

- Migrations in `migrations/` are forward-only. **Never edit an applied file**: add the next numbered one. Run with `npm run migrate` (as the database owner: `DATABASE_URL_MIGRATE`, falling back to `DATABASE_URL`). A migration that adds a table or sequence must also `GRANT` to `amin_app` (see Domain below).
- Postgres runs natively on this Windows server (no Docker). `.env` holds real passwords: never commit, print or paste it.
- Integration tests **wipe** `DATABASE_URL_TEST` on every run. It must end in `_test`; never point it at `amin`.

## Platform (`src/platform/`, Phase 4)

- **Two listeners, one process** (`src/main.ts`): `PublicModule` on `PORT`, `AdminModule` on `ADMIN_HOST:ADMIN_PORT` (default `127.0.0.1:4001`; keep it on an internal interface or VPN). Each has its own module graph, cookie names, CORS origin and OpenAPI document. Admin controllers are registered only in `AdminModule` and live under `/admin/...`. `bootstrap.ts` (`createApp`, `configureApp`) is shared by `main.ts` and the e2e harness.
- **Every route** declares `@Endpoint({ summary, params?, query?, body?, response? })` with zod schemas. That one declaration validates the request (`ValidationInterceptor` → `400 VALIDATION`, issues carry `body.x` / `query.x` / `params.x` paths) and feeds the OpenAPI document. A non-GET route is either `@Mutation()` (requires `Idempotency-Key`) or `@NoIdempotency(reason)`; `@SkipCsrf(reason)` is only for cookie-less server-to-server callers (PSP callbacks, webhooks). A test (`routeViolations`) fails when a route breaks these rules.
- **Errors:** throw a `DomainError(code, message?, params?)` with a code from `platform/errors/codes.ts` (add the code there first, and have the front-ends map it). `ProblemFilter` turns anything thrown into RFC 9457 problem+json `{type, title, status, code, params, requestId}`; unknown errors become an opaque `500 INTERNAL`. Ledger errors already extend `DomainError`. `params` is for front-end copy: never put secrets or PII in it.
- **HTTP idempotency** (`http_idempotency`, scope = `owner:<owners.id>` | `staff:<id>` | `anon`, 24 h TTL): same key + same request replays the stored response with `Idempotent-Replayed: true`; same key + different request is `409 IDEMPOTENCY_KEY_REUSED`; a concurrent duplicate is `409 IDEMPOTENCY_IN_PROGRESS`. Only successful responses are stored; a failed request releases its key. Derive ledger keys from it (`op:<id>:hold`). The session guards (Phase 6 customers, Phase 7 staff) must set `request.ownerId` / `request.staffId` (`RequestPrincipal` in `idempotency.interceptor.ts`); the scope column stays text because staff are not owners.
- **CSRF:** `GET /csrf` (or `/admin/csrf`) sets an HttpOnly `SameSite=Strict` cookie and returns `{csrfToken}` (an HMAC of the cookie); every non-GET needs the `X-CSRF-Token` header and an `Origin` equal to the front-end origin. Not bound to a session yet: Phase 6 must bind the token to the session id.
- **Time:** inject `Clock` (never `Date.now()` in rules); tests use `FakeClock`. Business days are Tehran days (`clock/tehran.ts`).
- **Redis/queues:** `REDIS` (ioredis, lazy) backs the rate limit, and the limiter fails closed: with Redis unreachable every rate-limited route answers 500 (404s still work). Keep Redis up wherever the API runs (the Windows dev server has none, so run the API on Linux or point `REDIS_URL` at a reachable one); jobs go through the `JobQueue` port (`BullJobQueue` in prod, `InMemoryQueue` in tests). Never import BullMQ from domain code.
- **Logs:** pino via Fastify with a redaction list (`http/logging.ts`) and a request id on every line and every response (`x-request-id`). Add new sensitive field names to `REDACTED_KEYS`. Request lines log the path without the query string.
- **Contracts:** `npm run contracts` (from the root) writes `packages/contracts/openapi.{public,admin}.json` and the generated TS types; commit them. CI runs `npm run contracts:check` and fails on drift. `GET /openapi.json` (`/admin/openapi.json`) is served outside production only.

## Domain (`src/ledger`, `audit`, `outbox`, `reference`, `platform/db`; Phase 5)

- **Ownership:** `owners` (user | org | the single system owner) -> `pockets` -> `accounts`. An account's `owner_id` must equal its pocket's (composite FK) and its identity is `(pocket_id, asset_id, state, lot_id)` with `NULLS NOT DISTINCT`, so one pocket has one account per asset and state, plus one per locked lot. Platform accounts (`psp_clearing`, `fee_revenue`, ...) are accounts in pockets of the system owner (`pockets.code`), made by `npm run seed:reference`. Get accounts with `LedgerService.getOrCreateAccount`; never insert into `accounts` by hand.
- **Ledger API:** `postWithin(tx, input)` joins the caller's transaction (the operation row, the posting and `OutboxService.enqueue` commit or roll back together); it wraps itself in a savepoint, so a domain failure (`INSUFFICIENT_FUNDS`, key reuse) leaves the caller's transaction usable. `post(input)` is the same in its own transaction. `reverse(id, key)` / `reverseWithin` post the negated entries (the database allows one reversal per transaction; a reversal cannot be reversed). `statement(accountId, cursor, limit)` pages entries newest first with the balance after each. Ledger keys derive from the operation: `op:<id>:hold`.
- **`withTransaction(pool, fn, {isolation})`** (`platform/db`, or the injectable `Db`): retries `40001` and `40P01` with backoff, so `fn` must be repeatable and never perform external side effects (use the outbox). Use `SERIALIZABLE` for check-then-write rules such as daily limits.
- **Audit:** `AuditService.record(entry, tx?)` appends to the hash-chained `audit_log` (pass the caller's `tx` so the row commits with the change). Writers serialize on an advisory lock. Keys on the log redaction list are masked before storing. `verifyChain()` walks the log; truncating the tail is invisible to it, so publish `head` to an external sink in Phase 30.
- **Outbox:** write events with `OutboxService.enqueue(tx, topic, payload)`; `OutboxRelay` (public app only, `OUTBOX_RELAY` / `OUTBOX_POLL_MS`) publishes them to the `outbox` queue with job id `outbox-<id>`, claimed with `FOR UPDATE SKIP LOCKED`. Delivery is at-least-once to the queue and deduplicated by job id, so consumers must still be idempotent.
- **DB role `amin_app`** (migration `0004`): the API should connect as it (`DATABASE_URL`); it has `SELECT, INSERT` only on ledger and audit tables, `UPDATE (balance)` only on `accounts`, and no `UPDATE`/`DELETE` on the versioned catalog. Migrations and `seed:reference` run as the owner (`DATABASE_URL_MIGRATE`). Role creation needs a superuser or CREATEROLE: where the migrating user lacks it, 0004 only warns, so run `CREATE ROLE amin_app NOLOGIN;` as a superuser, then `npm run grant:app-role`, then once per environment `ALTER ROLE amin_app LOGIN PASSWORD '...'` (secret store, never in a file). Later migrations `GRANT` to `amin_app` in their own file, guarded by `IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'amin_app')`; `grant:app-role` re-runs only `0004`, so on a machine where the role was created late, re-run those later grants by hand.
- **Catalog rows are never edited:** a change is a new row with a later `effective_from`. `placeholder = true` marks values that are the demo's guesses (everything seeded in Phase 5).
- **Dependency injection:** give class-typed constructor parameters an explicit `@Inject(Class)`. `tsx` scripts (`npm run contracts`) boot the app without decorator metadata, so an implicit injection fails there while Jest still passes.
## Verify before calling a change done

```
npm run typecheck && npm run lint && npm test && npm run build
```

This is an npm workspace (name `amin-backend`): the lockfile is at the repo root, and the full gate runs from the root. `no-non-null-assertion` is `warn` (5 legacy uses); don't add more.

Add a test for any ledger or rules change; the integration tests are the real check for locking and idempotency.

## Gotchas

- `tsconfig.build.json` sets `incremental: false` on purpose. `nest build` deletes `dist/` but not `.tsbuildinfo`, so incremental mode silently emits nothing on the second build.
- Jest runs in a sandbox: `process.loadEnvFile` doesn't reach its `process.env`. Read `.env` directly (see `test/db.ts`).
- `npm test` runs Jest with `--experimental-vm-modules` (`@fastify/cookie` loads `cookie` with a dynamic `import()`), serially (`maxWorkers: 1`) because the DB-backed specs share `DATABASE_URL_TEST` and reset its schema. `@fastify/middie` is replaced by `test/shims/middie.cjs` under Jest only (its path-to-regexp 9 is ESM-only and Jest 29 can't `require` it); the app uses no Express-style middleware, so nothing real is hidden. Production and `npm run contracts` use the real package.
- **e2e harness** (`test/app.e2e.ts`): `createTestApp("public" | "admin", { withTestRoutes, db, redisUrl })` boots the real adapter and plugins with the fake clock, an in-memory queue and no Redis (in-memory rate limit), and drives it with `fastify.inject`. `TransactionalDb` (`test/db.ts`) pins one connection in a transaction that is rolled back after each test (code that opens its own transaction gets savepoints; deferred constraint triggers only fire at the final rollback, so ledger tests keep a real pool). Test-only routes live in `test/test-routes.ts`.
- Specs that need Redis (`test/redis.int.spec.ts`: BullMQ round trip, shared rate-limit counters) run only when `REDIS_URL_TEST` is set; they are skipped on the Windows server.
- jest and `tsc` write progress to stderr, which PowerShell reports as an error. Run them via `cmd /c "... 2>&1"` and judge by the test summary.
- Domain errors (`InsufficientFundsError`, ...) extend `DomainError` and are mapped to problem+json by `ProblemFilter`.
- Writing a `.json` file from Windows PowerShell 5.1 with `Set-Content -Encoding utf8` adds a BOM that breaks `tsx` and `npm`. Edit JSON with the Edit tool or Node.
