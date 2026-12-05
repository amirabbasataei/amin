# Amin (Kif) Development Plan

> **How to use this file.** The plan is split into phases, and each phase fits in one Claude Code session.
> At the start of a session, read this file, the root `CLAUDE.md`, the `CLAUDE.md` of every package the phase touches, and
> `FRONTEND_AUDIT_PLAN.md` (the detailed inventory of client logic, IDs `A1`–`A20`). Do **one** phase per session.
> At the end, run the phase's verification, tick its row in the [tracker](#progress-tracker), add a line to the
> [session log](#session-log), and commit to `dev` with a message starting `Phase N: <title>`.

Written 2026-11-28, from the repository at commit `2fb222e`.

---

## Contents

1. [Where we are](#1-where-we-are)
2. [Decisions](#2-decisions)
3. [Target architecture](#3-target-architecture)
4. [Domain and data model](#4-domain-and-data-model)
5. [Cross-cutting conventions](#5-cross-cutting-conventions)
6. [Admin panel (پنل مدیریت) design](#6-admin-panel-design)
7. [External integrations](#7-external-integrations)
8. [Phases](#8-phases)
9. [Risks](#9-risks)
10. [Open questions](#10-open-questions)
11. [Progress tracker](#progress-tracker) · [Session log](#session-log)

---

## 1. Where we are

### What exists

| Area | State |
|---|---|
| `client/` | Next.js 16.4 / React 19.3 / Tailwind v4 demo. Persian and RTL. About 4,000 lines. Everything is simulated in `lib/store.tsx` (382 lines), persisted to `localStorage`, and seeded from `lib/seed.ts`. It has no tests, lint or CI. It still contains `DemoPanel`, `/admin`, the "any OTP code accepted" behaviour, and the client-side rules engine `check()`. **None of the audit's phases (0–4) have started.** |
| `backend/` | NestJS 11 on Fastify, with Postgres 17 running natively as the `postgresql-x64-17` service. Migration `0001_ledger.sql` holds an append-only double-entry ledger with a deferred balance trigger. `LedgerService.post()` provides idempotency (key plus request hash), ordered row locks and an overdraft guard, and is covered by unit and integration tests. Auth endpoints are 501 stubs. Also present: health, zod-validated env, helmet, cookie and rate-limit registration. |
| Repo | GitHub remote `amirabbasataei/amin`, branch `dev`. No CI, no root README and no root `CLAUDE.md`. |
| Machine | Windows Server 2019 with no Docker. **`node`/`npm` are not on PATH in the agent's shell.** Redis isn't installed, yet `REDIS_URL` is required by `env.ts`. |

### Gaps in the current backend that later phases depend on

These were found during the analysis. They aren't covered by `FRONTEND_AUDIT_PLAN.md`.

1. **The ledger has no owner model.** `accounts.pocket_id` is free text, and there are no users, pockets or assets tables, so nothing ties an account to a person or an org.
2. **There are no system or counterparty accounts.** That means no PSP clearing, bank settlement, fee revenue, FX/treasury, gold custody, fund custody, Amian escrow, Kariman payable or suspense accounts. Every customer operation needs them.
3. **`post()` owns its own DB transaction.** A business operation, such as a withdrawal, has to write its own row, a ledger transaction and an outbox event *atomically*. The ledger needs a `postWithin(tx, input)` variant that joins the caller's transaction, with `post()` kept as a wrapper.
4. **Ledger idempotency isn't HTTP idempotency.** The ledger key is per posting. The API needs a separate `Idempotency-Key` layer, scoped per user, that stores and replays the HTTP response. Ledger keys are then derived from it (`op:<id>:hold`, `op:<id>:settle`, ...).
5. **Locked lots can't be modelled.** `UNIQUE (pocket_id, asset_id, state)` allows only one "locked" row per asset, but the client has holdings with different `unlockAt` dates. The fix is a nullable `lot_id` in the account identity (see §4).
6. **No asset metadata exists in the database.** Decimals (rial 0, USD 2, gold 3, BTC 8, ETH 6 in the demo; check real ETH precision), rules and statuses are only in the client.
7. **There is no domain-error mapping**, OpenAPI document, request IDs, structured logging, audit log or outbox.
8. **There is no separate DB role.** The app should connect as a role without `UPDATE`/`DELETE` on ledger tables, in addition to the triggers.

---

## 2. Decisions

The decisions in `FRONTEND_AUDIT_PLAN.md` still hold. The ones below were added on 2026-11-28.

| # | Decision | Notes |
|---|---|---|
| D1 | **Admin panel = separate Next.js app in `admin/`.** It is Persian and RTL, with Next 16, Tailwind v4, the same tokens and the Estedad font. It shares code with `client/` through an npm workspace package (`packages/fa-kit`). | It is a separate origin (e.g. `admin.<domain>`), so customer and staff cookies never share a scope. |
| D2 | **Admin API = same NestJS codebase, second listener.** `main.ts` boots two Fastify apps: public on `PORT` (4000) and admin on `ADMIN_PORT` (4001, bound to the internal network or VPN only). Admin controllers are registered only on the admin app. Each app gets its own OpenAPI document. | One deployable and one ledger. The admin surface is never reachable from the public listener, even by path mistakes. |
| D3 | **Staff auth = Argon2id password + mandatory TOTP.** Staff accounts are created only by a super-admin, with recovery codes. Idle timeout is 15 min, absolute 8 h, and re-auth is required for sensitive actions. | Passkeys can be added later as a second factor. |
| D4 | **Admin scope for v1: all four groups.** Support & users, finance & maker-checker, compliance, config & reports (including Amian migration ops). | |
| D5 | **Redis-compatible store on Windows.** Install **Memurai** (Redis 7-compatible Windows service) and use it for sessions, rate limits and BullMQ queues, behind a `RedisModule`. | Check the Memurai licence for production: the Developer edition isn't for production. If production ends up on Linux, use Redis or Valkey there. Garnet is a fallback, but check BullMQ's Lua-script compatibility before choosing it. |
| D6 | **Providers (target, behind adapters):** Kavenegar or another provider for SMS/OTP; **Zarinpal** (a payment facilitator; chosen 2026-12-05, Q1) for top-ups; **Finnotech / Jibit** for IBAN inquiry, Shahkar (mobile ↔ national ID), KYC and possibly payouts; **Charisma (کاریزما)** for the gold fund (fund-unit issuance and redemption). | Each provider gets an interface, an in-repo fake for dev and tests, and a real adapter. The real adapter is built in its feature phase once credentials exist. |
| D7 | **Release scope = everything in the demo** before the first public release. Internally, the core rial wallet still lands first (Phases 15–17) so it can go to a staging pilot early. | |
| D8 | **Amian legacy integration is real.** Contract details come later. Migration is a late phase behind an `AmianGateway` adapter. | |
| D9 | **Monorepo with npm workspaces:** `client`, `admin`, `backend`, `packages/contracts`, `packages/fa-kit`. | Lockfiles merge into one root `package-lock.json`. |
| D10 | **Contract-first, code-generated.** Backend zod schemas produce the OpenAPI 3.1 documents (`packages/contracts/openapi.public.json`, `openapi.admin.json`), which are committed. CI fails if they drift. Front-ends generate types with `openapi-typescript` and call through `openapi-fetch`. | One source of truth for types and validation. |
| D11 | **Time.** Store `timestamptz` in UTC. Business days (daily limits, schedules, settlement cut-offs) are evaluated in `Asia/Tehran` through an injectable `Clock`. Dates are shown in the Jalali calendar via `Intl` `fa-IR-u-ca-persian`. | No client clock is ever used for business logic. |
| D12 | **Admin copy tone is formal administrative Persian.** The customer app stays informal. | Assumption; change it if you disagree. |

---

## 3. Target architecture

```
amin/
  package.json               npm workspaces root; shared scripts (typecheck/lint/test/build across all)
  CLAUDE.md                  root rules: money rules, phase protocol, where things live
  DEVELOPMENT_PLAN.md        this file
  FRONTEND_AUDIT_PLAN.md     detailed client inventory (A1–A20, rule codes)
  .github/workflows/ci.yml   Postgres + Redis service containers; per-workspace jobs
  packages/
    contracts/               generated openapi.*.json + generated TS types (public, admin)
    fa-kit/                  Persian formatting (fa digits, rial, Jalali date), bidi helpers,
                             theme tokens CSS, money display helpers (decimal-string, bigint), no React state
  backend/
    src/
      main.ts                boots public app (4000) + admin app (4001)
      platform/              errors (problem+json), idempotency, csrf, request-id, logging, clock, redis, queue, outbox
      ledger/                (exists) + postWithin, reversal, statements
      identity/              users, sessions, otp, passkeys, step-up
      kyc/  banking/         KYC levels, Shahkar, IBAN, bank accounts
      catalog/               assets, rules, fees, limits, feature flags (versioned config)
      policy/                port of check(): allowedActions + error codes
      wallet/                pockets, holdings view, transactions view
      quotes/                price feeds, fee calc, quote issue/consume
      operations/            topup, withdraw, transfer, convert, gold, funds, invest, donate, qr, gift, profits
      automation/            schedules, round-up, split (BullMQ workers)
      orgs/                  org accounts, members, roles, org approvals
      notifications/  disputes/
      migration/             Amian linking + staged migration
      admin/                 staff auth, RBAC, maker-checker, support, finance, recon, compliance, config, reports
      integrations/          sms/, psp/, finnotech/, jibit/, charisma/, amian/, kariman/  (interface + fake + real)
    migrations/              forward-only SQL
  client/                    customer app (port 3100)
  admin/                     staff app (port 3200), Persian RTL
```

**Request path (customer).** Browser → `client` (Next) → `fetch` with `credentials: "include"` → public API (4000) → guards (session, CSRF, rate limit) → controller (zod) → service → `policy` → `ledger.postWithin` + outbox in one DB transaction → response. Workers (BullMQ) then process outbox events: notifications, PSP inquiries, payouts.

**Request path (staff).** Browser → `admin` (Next) → admin API (4001, internal) → staff session + TOTP-verified guard → RBAC permission guard → audit interceptor (logs every request) → service. A sensitive write becomes an `approval_request` and is only executed by a different staff member who holds the checker permission.

---

## 4. Domain and data model

These tables are introduced over several migrations. Names are proposals; the phase that adds each table finalizes it.

**Identity:** `users` (id, phone_e164 unique, national_id_hash, national_id_enc, full_name, kyc_level, status active/suspended/closed, legacy_amian_id), `user_sessions` (Redis, with an audit row in Postgres), `otp_challenges` (hash of code, attempts, expires_at), `passkeys` (credential_id, public_key, counter, transports), `devices`.

**KYC / banking:** `kyc_cases` (level requested, provider, provider_ref, status, result payload encrypted), `bank_accounts` (iban, bank_code, owner_name_from_inquiry, match_status, verified_at, deleted_at).

**Catalog (versioned config):** `assets` (id, kind, product, decimals, status), `asset_rules` (transferable, withdrawable, convert_to[], lock_days, min_kyc, …, effective_from), `fee_schedules` (operation, asset, pct_bp, fixed_minor, min/max, effective_from), `kyc_limits` (level, per_tx, daily_tx, daily_withdraw, effective_from), `feature_flags` (product outages such as `amian.down`, which replace the demo scenarios). Rows are added, never edited in place, and every change goes through maker-checker.

**Ownership and ledger:**
- `owners` (id, kind `user|org|system`, ref_id).
- `pockets` (id, owner_id, kind `system|goal|org`, product, name, color, icon, goal_minor, locked_until, chain_addresses).
- `lots` (id, unlock_at, source_operation_id) for locked Amian/fund positions.
- `accounts` gains `owner_id`, `pocket_id → pockets`, `lot_id` nullable, and `kind` (`customer|system`). The unique key becomes `(pocket_id, asset_id, state, lot_id)` using `NULLS NOT DISTINCT` (Postgres 15+).
- System accounts, one per asset where relevant: `psp_clearing`, `bank_settlement`, `payout_in_flight`, `fee_revenue`, `fx_treasury`, `gold_custody`, `fund_custody:<fund>`, `amian_escrow`, `kariman_payable`, `gift_liability`, `suspense`, `migration_opening`.

**Operations (business records; each links to ledger transactions):** `operations` (id, owner_id, type, status state machine, idempotency_key unique per owner, quote_id, request jsonb, result jsonb, created_at). Per-type detail tables: `topups` (psp, token, ref_num, verified_at), `withdrawals` (bank_account_id, payout_ref, rail, bounced_at), `conversions`, `gold_orders`, `fund_orders` (charisma_ref, nav, T+n), `investments`, `donations`, `qr_payments`, `gifts` (code_hash, expires_at, redeemed_by), `profit_distributions`.
- `quotes` (id, owner_id, operation, params_hash, rate, fee_minor, receive_minor, expires_at, consumed_at). A quote is single-use and bound to the user and the exact parameters.
- `http_idempotency` (owner_id, key, request_hash, status, response jsonb, expires_at).

**Other tables:**
- Automation: `schedules`, `schedule_runs` (occurrence key unique), `automation_settings` (round-up, split).
- Social: `notifications`, `disputes`, `dispute_events`, `orgs`, `org_members`, `org_roles`, `org_approvals`.
- Migration: `migration_cohorts`, `migration_accounts` (stage, scheduled_at, snapshot_before, snapshot_after, recon_status).
- Admin: `staff_users`, `staff_roles`, `staff_role_permissions`, `staff_sessions`, `approval_requests`, `approval_decisions`, `compliance_alerts`, `freezes`, `recon_runs`, `recon_items`.
- Audit: `audit_log`, append-only and **hash-chained** (`prev_hash`, `hash`). Actor (user/staff/system), action, target, before/after (PII-redacted), ip, user_agent, request_id. It has the same append-only triggers as the ledger.
- `outbox` (id, topic, payload, created_at, published_at).

**Balance states** stay as separate accounts: `free | blocked | locked | pending | pledged | claimable`. A hold is a ledger move from `free` to `blocked`. A freeze is a move from `free` to `blocked` with a `freeze_id` in the meta. Nothing is a flag on a balance.

**Daily limits** are computed from `operations` within the Tehran calendar day (`SUM … WHERE created_at >= tehran_day_start`), guarded by a per-user advisory lock. They are never a counter that has to be reset.

---

## 5. Cross-cutting conventions

- **Money:** `bigint` minor units. It travels as a decimal-string `amount` together with `assetId`, and front-ends use the asset's `decimals` from `GET /assets` to display it. There is no fee or rate math in any front-end. In `fa-kit`, `formatAmount(minor: string, decimals)` handles display and `parseAmountInput(text, decimals) → minor string` handles input, both done with string arithmetic.
- **Errors:** RFC 9457 `application/problem+json` with `{type, title, status, code, params, requestId}`. There is one catalog, `platform/errors/codes.ts`, holding the audit's codes (`ACCOUNT_READ_ONLY`, `PRODUCT_UNAVAILABLE`, `FUNDS_FROZEN`, `POCKET_LOCKED`, `KYC_REQUIRED`, `BANK_UNVERIFIED`, `DAILY_LIMIT`, `ASSET_RULE`, `INSUFFICIENT_FUNDS`) plus `QUOTE_EXPIRED`, `QUOTE_MISMATCH`, `STEP_UP_REQUIRED`, `IDEMPOTENCY_KEY_REUSED`, `RATE_LIMITED`, `OTP_INVALID`, `OTP_LOCKED`, `APPROVAL_SELF_FORBIDDEN`, and so on. Each front-end maps codes to Persian copy in a single file (`problem-messages.ts`). The client uses the three-part where/what/next format; the admin uses short formal messages.
- **Idempotency:** every mutation requires an `Idempotency-Key` header (UUID v4). The same key and body replay the stored response; the same key with a different body returns `409 IDEMPOTENCY_KEY_REUSED`.
- **Quotes:** `POST /quotes {operation, params}` returns `{quoteId, rows, expiresAt}`, and `POST /<op> {quoteId, …}` consumes it. Params are re-validated against `params_hash`.
- **Sessions and CSRF:**
  - The customer cookie is `__Host-kif_sid` and the staff cookie is `__Host-amin_admin_sid`. Both are HttpOnly, Secure, `SameSite=Strict`, and only an opaque ID that is looked up in Redis.
  - CSRF uses `Origin`/`Sec-Fetch-Site` checks plus a required `X-CSRF-Token` header (synchronizer token from `GET /csrf`) on non-GET requests.
- **Step-up:** sensitive endpoints return `401 STEP_UP_REQUIRED {methods}`. After an OTP or passkey re-verify, the session holds a short-lived `stepUp{purpose, until}`. It is required for withdrawals, bank-account and passkey changes, gifts above a threshold, and org withdrawals.
- **Authorization:** customer resources are always filtered by `owner_id` from the session. There is no ID-only lookup, which prevents IDOR. Each resource carries `allowedActions[]` with reason codes, so the UI never re-derives rules.
- **Logging:** pino JSON with a request ID. PII is redacted (phone, national ID, IBAN, names, amounts in auth logs). Every error log carries `requestId`.
- **Audit:**
  - Every state-changing customer request writes an `audit_log` row.
  - Every admin request writes one too, including **reads of PII** ("reveal" actions).
- **Outbox:** side effects (SMS, push, provider calls) are enqueued from the outbox after commit. They never run inside the money transaction.
- **Dates:**
  - Server: ISO UTC only.
  - Display: `fa-kit/date.ts` (Jalali via `Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran' })`).
  - Admin date pickers: `react-day-picker` with its Persian calendar.
- **Bidi:** wrap IBANs, refs, phone numbers, codes and Latin tokens in `<bdi dir="ltr">` (a `Ltr` component in `fa-kit`). Use logical CSS properties only.
- **Testing:**
  - Backend: unit tests for pure rules, integration tests against `amin_test` (Postgres) and `fastify.inject` e2e for each endpoint, including auth, IDOR and idempotency cases.
  - Front-ends: Vitest + Testing Library for units, Playwright with `page.route` fixtures for e2e, and axe.
- **Verification commands (Windows):** run through `cmd /c "npm run <x> 2>&1"` and judge by the summary (see `backend/CLAUDE.md`).
- **Git:**
  - All phases are done directly on `dev`: no per-phase branches or PRs. One commit (or a few) per phase, the first starting `Phase N: <title>`; push and check CI.
  - The tracker row records the phase's commit.
  - Never commit `.env`.

---

## 6. Admin panel design

### 6.1 Principles

- **Persian-first, RTL.** Set `<html lang="fa" dir="rtl">`. The sidebar sits on the start (right) side. Numbers use Persian digits via `fa-kit`, and identifiers are isolated LTR.
- **Nothing is executed by one person** if it moves money, changes config, freezes funds or alters a staff role. It becomes a request that a second, differently-permissioned person approves. The server enforces this; the UI only reflects it.
- **Least privilege and audited reads.** PII is masked by default (`۰۹۱۲•••۴۵۶۷`, `IR•• •••• … ۷۸۹۰۱`). "نمایش" (reveal) is a permissioned action that is logged with a reason.
- **No direct ledger access.** Corrections are reversing or adjusting postings through suspense accounts, made by approved handlers.
- **Environment banner.** The top bar shows `آزمایشی` (staging, amber) or `عملیاتی` (production, red) so staff always know where they are.
- **Desktop-first** (≥1280 px tables) but usable at 1024 px. Keyboard navigable, with a visible focus outline and WCAG 2.2 AA contrast.

### 6.2 Tech

- **Framework:** Next.js 16 App Router, client components for data screens, React 19 and Tailwind v4. Theme tokens are imported from `packages/fa-kit/theme.css`, with a denser admin scale.
- **Data:**
  - TanStack Query + `openapi-fetch` (generated admin types).
  - TanStack Table for server-paginated tables (cursor, sort and filter as URL search params, so views are shareable).
- **Forms:** react-hook-form + zod, using schemas generated from the contract where possible.
- **Charts:** a small dependency (e.g. Recharts) on KPI pages only.
- **Security:**
  - CSP with a nonce in `src/proxy.ts`, `frame-ancestors 'none'`, and `connect-src` limited to the admin API origin.
  - Nothing is stored in `localStorage` except UI preferences (column widths, density).

### 6.3 Roles and permissions (initial matrix)

Permissions are strings like `users.read`, `users.pii.reveal`, `users.sessions.revoke`, `tx.read`, `disputes.read`, `disputes.manage`, `adjustments.request`, `adjustments.approve`, `freeze.request`, `freeze.approve`, `config.request`, `config.approve`, `recon.run`, `recon.resolve`, `audit.read`, `reports.read`, `staff.manage`, `migration.manage` and `orgs.verify`.

| Role (fa) | Role id | Typical permissions |
|---|---|---|
| پشتیبانی | `support` | users.read, users.sessions.revoke, tx.read, disputes.read, disputes.manage |
| کارشناس مالی (ثبت‌کننده) | `finance_maker` | tx.read, adjustments.request, recon.run, recon.resolve(request) |
| ناظر مالی (تأییدکننده) | `finance_checker` | tx.read, adjustments.approve |
| انطباق | `compliance` | users.read, users.pii.reveal, users.sessions.revoke, freeze.request, alerts.manage, audit.read |
| سرپرست انطباق | `compliance_lead` | freeze.approve, audit.read |
| مدیر پیکربندی | `config_admin` | config.request |
| مدیریت | `management` | config.approve, reports.read |
| حسابرس | `auditor` | read-only everything, including audit.read; no reveal |
| مدیر سیستم | `super_admin` | staff.manage (role changes themselves need a second super_admin) |

Server rules: the checker must not be the maker, must hold the `.approve` permission, and requests expire (default 72 h). The decision and the execution result are both recorded.

### 6.4 Information architecture and screens

| Nav (fa) | Route | Purpose | Phase |
|---|---|---|---|
| ورود | `/login`, `/login/totp`, `/enroll` | Password → TOTP. First login forces a password change and TOTP enrolment, then shows recovery codes once. | 8 |
| پیشخوان | `/` | My queue (approvals waiting for me, assigned disputes, open alerts), today's key numbers. | 8 → 27 |
| کاربران | `/users`, `/users/[id]` | Search (phone, national ID, user id, tx ref). User 360 tabs: پروفایل، احراز هویت، کیف و جیب‌ها، تراکنش‌ها، حساب‌های بانکی، نشست‌ها و دستگاه‌ها، پرونده‌ها، مسدودی‌ها، لاگ. | 13 |
| تراکنش‌ها | `/transactions`, `/transactions/[ref]` | Lookup by ref. Shows the operation, its ledger postings (read-only) and provider refs. | 13 |
| پرونده‌ها | `/disputes` | Queue, assignment, status workflow, internal notes vs. message to the customer. | 13, 24 |
| تأیید دونفره | `/approvals` | Inbox (waiting for me / requested by me / all). Diff view of the request, approve or reject with a reason. | 14 |
| اصلاح و بازگشت وجه | `/finance/adjustments` | Request an adjustment, refund or reversal. Every one is a maker-checker request. | 14 |
| مغایرت‌گیری | `/finance/recon` | Daily runs per counterparty (PSP, bank, Charisma, Amian, Kariman). Matched, unmatched, resolve. | 18 |
| انطباق | `/compliance/alerts`, `/compliance/freezes` | Alert queue (velocity, structuring, top-up→withdraw), case notes, freeze/unfreeze requests. | 19 |
| لاگ حسابرسی | `/audit` | Filterable, exportable audit trail with hash-chain verification status. | 19 |
| پیکربندی | `/config/assets`, `/fees`, `/limits`, `/kyc-levels`, `/products` | Versioned config with an effective date. Changes are maker-checker requests. Product availability replaces the demo scenarios. | 27 |
| گزارش‌ها | `/reports` | KPIs (active users, volume, fee revenue, migration %, multi-product %, success rate). Safe CSV/XLSX export. | 27 |
| مهاجرت امیان | `/migration` | Cohorts, schedule, progress, per-account reconciliation, rollback. | 28 |
| سازمان‌ها | `/orgs` | Verify an org's identity, members, org approvals overview. | 26 |
| کارکنان و نقش‌ها | `/staff` | Create staff, assign roles (maker-checker), reset TOTP (maker-checker), deactivate. | 8 |
| حساب من | `/me` | Change password, regenerate recovery codes, active sessions. | 8 |

### 6.5 Shared UI kit for admin (`admin/src/components/ui`)

`AppShell` (sidebar, top bar, env banner, global search), `PageHeader`, `DataTable` (server pagination, column visibility, empty, loading and error states, sticky header, RTL sort icons), `FilterBar`, `KeyValue`, `Money` (amount + asset + `dir` handling), `Ltr`, `MaskedValue` (with reveal → reason dialog), `StatusPill`, `Dialog`/`Drawer` (focus trap, Esc, `aria-modal`), `ConfirmWithReason`, `ApprovalDiff`, `JalaliDate`, `JalaliRangePicker`, `Tabs` (ARIA, arrow keys mirrored for RTL), `Toast`, `ErrorState` (problem+json → Persian message + requestId copy button).

---

## 7. External integrations

Every provider lives in `backend/src/integrations/<name>/` as `port.ts` (the interface), `fake.ts` (deterministic, controllable from tests with scenario hooks, which replace the client's `DemoPanel` scenarios) and `<real>.ts`. The adapter is chosen by env (`SMS_PROVIDER=fake|kavenegar`). Provider calls happen in workers, with timeouts, retries using backoff (reads only, or idempotent writes using the provider's own reference), and a circuit breaker that flips a `feature_flags` outage.

| Port | Real target | Used for | Phase |
|---|---|---|---|
| `SmsSender` | Kavenegar (Verify/Lookup templates) | OTP, step-up, notifications | 6 |
| `IdentityInquiry` | Finnotech or Jibit, **Shahkar** | Mobile ↔ national-ID match at signup / KYC 1 | 10 |
| `KycProvider` | Finnotech / Jibit (identity, face match) | KYC 2/3 | 10 |
| `BankInquiry` | Finnotech / Jibit (IBAN → owner) | Bank account verification (A12, A13) | 10 |
| `PaymentGateway` | **Zarinpal**, REST v4 | Top-up: request → StartPay → callback → verify (`auto_verify: false`), inquiry and the unverified list. `reverse` is not used | 15 |
| `PayoutRail` | Bank API or Finnotech/Jibit transfer (Paya/Satna/Pol) | Withdrawals, bounces | 17 |
| `PriceFeed` | TBD per asset (USD, crypto, gold) | Quotes | 16, 20 |
| `FundGateway` | **Charisma** | Gold fund (and other funds?) issue/redeem, NAV, T+n settlement | 20 |
| `AmianGateway` | Legacy Amian API (contract later) | Projects, invest, profits, account link, migration snapshot | 21, 28 |
| `KarimanGateway` | Qatreh/Kariman sibling project | Plans, donations, waqf receipts | 22 |

---

## 8. Phases

Each phase lists its **goal**, **prerequisites**, **tasks**, **done when** and **out of scope**. Tracks: **F** = foundation, **B** = backend, **C** = customer client, **A** = admin. Phases 1–3 (client-only) can run in parallel with 4–7 if two people are working.

Every phase is done only when it also meets these conditions:
- typecheck, lint, test and build pass in every touched workspace, and CI is green.
- New endpoints are in the OpenAPI document and the contracts are regenerated.
- Every new mutation has an e2e test covering idempotent replay, the wrong owner (IDOR) and an invalid body.
- No new `number` is used for money and no floats appear in amounts.
- The tracker row is ticked and the session log updated.
- The `CLAUDE.md` files are updated when a convention changes.

---

### Phase 0: Repo foundations (F)

**Goal:** make every later session reproducible and checked by CI.
**Tasks**
1. Put Node on PATH (install Node 24 LTS or 22 LTS with nvm-windows) and add `.nvmrc` and `engines`. Document it in the root README.
2. Install **Memurai** as a Windows service, with `REDIS_URL` in `.env`. Spike: run a BullMQ queue/worker round trip and record the result in the session log. If it fails, open the D5 fallback.
3. Convert to npm workspaces (`client`, `backend`, and empty `packages/contracts`, `packages/fa-kit`). Make one root lockfile. Fix `client/next.config.ts` `turbopack.root` for the workspace root.
4. ESLint (flat config) + Prettier in both apps. `typescript-eslint` strict, `jsx-a11y` and `react-hooks` in client. Turn on `noUncheckedIndexedAccess` and remove `allowJs`. Pin exact dependency versions.
5. Root scripts: `typecheck`, `lint`, `test`, `build` running across workspaces.
6. `.github/workflows/ci.yml`:
   - Node from `.nvmrc`, with Postgres 17 and Redis service containers.
   - Backend migrate + test against `amin_test`.
   - Client typecheck, lint and build.
   - gitleaks, `npm audit --omit=dev` and jscpd (warning only for now).
7. Add Renovate config and `CODEOWNERS`.
8. Root `CLAUDE.md`: the phase protocol (top of this file), money rules (link to the backend one), the workspace map and the Windows command gotchas.

**Done when:** `npm run typecheck && npm run lint && npm test && npm run build` passes from the root, CI is green on `dev`, and the BullMQ spike result is recorded.
**Out of scope:** any behaviour change.

### Phase 1: Client — remove the dangerous surface (C)

**Prerequisites:** P0. **Covers:** audit Phase 1.
**Tasks**
- Delete `DemoPanel`, the scenario menu items, the `setScenario`, `reset` and `settlePending` methods and the `Scenario` type. Remove the "any code accepted" hint.
- Delete `client/src/app/admin` and its nav entries. Copy its requirements into §6 (already done here).
- Security headers and a CSP with a nonce in `src/proxy.ts` (read `node_modules/next/dist/docs/` first). Add `poweredByHeader: false`.
- Add `src/lib/env.ts` (zod) and remove the `localhost` fallback in `PRODUCT_SITES`.
- Add `src/lib/safe-href.ts` and apply it to `Notice.href` and `Block.action.href`.
- CSV export: quote every field and neutralize formula prefixes.
- Bump the seed `version`.

**Done when:** the audit's §4 Phase 1 checks pass (headers via `curl -sI`, no demo or admin strings in `.next/static`, `/admin` returns 404).

### Phase 2: Client — layout and UI primitives (C)

**Prerequisites:** P1. **Covers:** the first half of audit Phase 2.
**Tasks**
- Move pages into the `(public)`/`(app)` route groups and add `error.tsx`, `global-error.tsx` and `not-found.tsx`.
- Split `components/ui.tsx` into `components/ui/*` primitives (Button, Field with a fieldset mode, TextInput, Select, AmountInput, SegmentedControl, Switch, ChipGroup, SwatchPicker, ProgressBar, ListRow, KeyValueList, Card, Banner, Pill, Empty, Page, PageHead, Section, Dialog/Drawer, ActionTile). Domain components move to `features/*`.
- Replace the duplicates listed in audit §2. Add `lib/nav.ts` and `tx-meta.ts`, and replace hex literals with tokens.
- Move `format.ts` into `packages/fa-kit` (so the admin can reuse it) and re-export it from the client.
- ESLint boundaries: `no-restricted-imports` and the ban on raw `<button>/<input>/<select>` in `app/**`. Add `components/ui/README.md`.

**Done when:** every page renders as before (manual click-through), jscpd reports less duplication, and lint fails on a raw `<button>` in `app/`.

### Phase 3: Client — OperationFlow (C)

**Prerequisites:** P2. **Covers:** the second half of audit Phase 2.
**Tasks:**
- Build `features/operations/` (`useOperation`, `OperationFlow`, `Invoice`, `Receipt`, `Blocker`, `problem-messages.ts` keyed by the §5 error codes).
- Port all 11 operation pages onto it. At this stage it still runs on the temporary store, but `check()` already returns **error codes** that `problem-messages.ts` translates.
- Generate a fresh `crypto.randomUUID()` key per intent, which fixes the shared split key in `AutoSettings`.
- Add Vitest + Testing Library tests for each `OperationFlow` state.

**Done when:** all 11 pages run through `OperationFlow`, the state tests pass, and the pages contain no hand-built `Block` objects.

### Phase 4: Backend platform (B)

**Prerequisites:** P0.
**Tasks**
1. Dual listener (D2): public and admin Fastify apps from one `main.ts`, each with its own module graph root and its own Swagger document. Add `ADMIN_PORT` to env.
2. `platform/errors`: code catalog, a `DomainError` base, and a global exception filter → problem+json (maps the existing ledger errors). Zod validation pipe → `400 VALIDATION` with field paths.
3. Request ID (`x-request-id` in and out) and pino logging with a redaction list.
4. `platform/clock` (injectable, with a fake for tests and Tehran day helpers).
5. `platform/redis` (ioredis) and `platform/queue` (BullMQ). Switch the rate limit to the Redis store.
6. `platform/idempotency`: interceptor + `http_idempotency` table (migration `0002`). Requires the header on `@Mutation()` routes.
7. `platform/csrf`: `GET /csrf` + guard (Origin check + token).
8. OpenAPI: zod → OpenAPI 3.1 (`nestjs-zod` or `zod-openapi`), plus a script `npm run contracts` that writes `packages/contracts/openapi.{public,admin}.json` and generated TS. Add a CI drift check.
9. E2E harness: `test/app.e2e.ts` helper that boots the apps with `fastify.inject`, a transaction-scoped DB and the fake clock.

**Done when:**
- e2e tests pass for the problem+json shape, idempotent replay (same response, header `Idempotent-Replayed: true`), key reuse 409, CSRF rejection and the admin route being absent on the public port.
- The contracts are generated.

### Phase 5: Domain schema and ledger v2 (B)

**Prerequisites:** P4.
**Tasks**
1. Migration `0003_domain.sql`:
   - Tables: `owners`, `users` (minimal), `pockets`, `lots`, `assets`, `asset_rules`, `fee_schedules`, `kyc_limits`, `feature_flags`, `operations`, `quotes` (shell), `audit_log` (hash-chained, append-only trigger) and `outbox`.
   - Alter `accounts` with owner, pocket FK, lot and kind, and change the unique key.
2. Migration `0004_roles.sql`: DB role `amin_app` with `INSERT, SELECT` only on ledger and audit tables. Document how the app connects as it, and keep migrations running as the owner.
3. `LedgerService.postWithin(tx, input)`, `reverse(transactionId, key)`, `statement(accountId, cursor)`, and a `getOrCreateAccount(pocket, asset, state, lot)` helper. Keep `post()` as a wrapper.
4. `platform/db`: `withTransaction(fn)` helper (sets `SERIALIZABLE` where needed, retries on `40001`).
5. Reference-data seed script `npm run seed:reference`. It holds assets and rules translated from `client/src/lib/seed.ts` (placeholder values, flagged), fee schedules, KYC limits and system accounts. **No demo users.**
6. `AuditService.record()` with a hash chain and a verification query.
7. `OutboxService` with an enqueue-in-transaction method and a relay worker.

**Done when:**
- Integration tests pass: postWithin rolls back with the caller, lots are unique per unlock date, the app role can't `UPDATE ledger_entries`, the audit chain verifies and detects tampering, and outbox rows publish exactly once.

### Phase 6: Customer identity — OTP and sessions (B)

**Prerequisites:** P5. **Covers:** A2–A5, A10 (server side).
**Tasks**
- `SmsSender` port with fake and Kavenegar adapters (Lookup templates, no secrets in logs).
- `POST /auth/otp/request`: Iranian mobile validation (normalize to `+98…`), per-phone and per-IP rate limits, a hashed 6-digit code with a 2-minute TTL, a resend cooldown and a generic response that doesn't reveal whether the account exists.
- `POST /auth/otp/verify`: 5 attempts before lockout, constant-time compare, user created on first verify, session created in Redis, `__Host-kif_sid` cookie, and session-ID rotation.
- `POST /auth/logout`, `GET /me`, `GET /me/sessions`, `DELETE /me/sessions/{id}`.
- Session guard, `@CurrentUser()` decorator and owner scoping helper.
- `POST /auth/legacy-link` is a stub returning `501` until P28. Note A6.

**Done when:** e2e tests pass for the happy path, wrong code, lockout, rate limit, expired code, logout invalidation, cookie flags, and the fake SMS capturing the code in tests.

### Phase 7: Staff identity, RBAC, admin audit (B, A)

**Prerequisites:** P5.
**Tasks**
- Migration: `staff_users`, `staff_roles`, `staff_role_permissions`, `staff_sessions` (audit).
- Seed the roles from §6.3. A CLI `npm run staff:create-superadmin` runs interactively on the server and is the only bootstrap path.
- Argon2id hashing (`@node-rs/argon2`), password policy and breach check (local list).
- TOTP (`otplib`) with an encrypted secret (an `ENCRYPTION_KEY` env, AES-256-GCM via `platform/crypto`), 10 hashed recovery codes and a replay guard (last used step).
- Endpoints on the admin app:
  - `POST /admin/auth/login` returns a partial session that needs TOTP.
  - `POST /admin/auth/totp`, `POST /admin/auth/enroll`, `POST /admin/auth/logout`, `GET /admin/me`.
  - Staff CRUD. Role changes are recorded as pending approvals once P14 lands; until then only a super_admin may change roles, and it is audited.
- Guards: `StaffSessionGuard` (TOTP-verified, idle 15 min and absolute 8 h), `@RequirePermission()`, and a re-auth window for sensitive actions.
- `AdminAuditInterceptor`: every admin request writes `audit_log` (actor = staff).
- Optional IP allowlist (`ADMIN_ALLOWED_CIDRS`).

**Done when:** e2e tests pass for login without TOTP → 401, permission denied → 403 audited, session timeout, recovery-code single use and the TOTP replay rejected.

### Phase 8: Admin app scaffold (A)

**Prerequisites:** P7, and P2 for `fa-kit`.
**Tasks**
- `admin/` workspace: Next 16, Tailwind v4 and Estedad. `<html lang="fa" dir="rtl">`. Port 3200. Security headers and CSP proxy, env validation.
- `packages/fa-kit`: theme tokens CSS, `formatAmount`, `faDigits`, `JalaliDate`, `Ltr`, `mask*` helpers. Unit tests.
- API client: `openapi-fetch` with admin types, CSRF header, problem+json → `ApiError` and a 401 → `/login` redirect. TanStack Query provider.
- UI kit from §6.5 (at least AppShell, PageHeader, DataTable, Dialog, Tabs, StatusPill, MaskedValue, ErrorState, Toast, Money, JalaliDate).
- Screens:
  - ورود → TOTP → first-login enrolment (QR code rendered locally, recovery codes shown once).
  - پیشخوان (placeholder cards) and حساب من.
  - کارکنان و نقش‌ها (list, create, deactivate, roles).
- Persian copy file and `problem-messages.ts` for admin.
- Admin `CLAUDE.md`: RTL rules, formal tone, no logic, permissions come from `GET /admin/me`, and navigation hides what the staff member can't access (the server still enforces it).
- Vitest + Playwright smoke tests (login flow with fixtures) and axe on the login and shell pages.

**Done when:** a seeded super-admin can log in with TOTP, create a support user, and see a nav limited by permissions. Axe reports no serious violations, and `dir="rtl"` looks right in screenshots for both Chrome and Firefox.

### Phase 9: Passkeys and step-up (B, C)

**Prerequisites:** P6. **Covers:** A7, A8.
**Tasks**
- Backend:
  - `@simplewebauthn/server`: registration and login options + verify, with `rpId` and origin from env, counter checks and a server-side challenge store (Redis, 5 min).
  - `GET/POST/DELETE /me/passkeys` (all behind step-up).
  - Step-up framework: `@RequireStepUp('withdraw')` → `401 STEP_UP_REQUIRED`, and `POST /auth/step-up/{otp|passkey}`.
- Client: `features/auth/passkey.ts` on `@simplewebauthn/browser`, and a `StepUpDialog`.
- Settings page: remove the fake 2FA toggle (A9).

**Done when:** e2e tests pass with a virtual authenticator in Playwright (Chromium CDP) and step-up expiry.

### Phase 10: KYC and bank accounts (B)

**Prerequisites:** P6. **Covers:** A11–A13.
**Tasks**
- Ports `IdentityInquiry` (Shahkar), `KycProvider` and `BankInquiry`, each with a fake and a Finnotech **or** Jibit adapter (one real adapter, chosen in-session from the available contract).
- KYC level 1 = OTP + national ID + Shahkar match. Levels 2/3 are asynchronous provider cases (`POST /kyc/{level}/start`, a webhook or polling worker, and `GET /kyc`).
- `POST /bank-accounts` runs IBAN mod-97 validation, a bank-code lookup and an owner inquiry, then matches the owner against the KYC name (normalized Persian: ی/ي, ک/ك, ZWNJ, spaces). `DELETE` requires step-up.
- `GET /me/limits` reads from `kyc_limits`.
- The national ID is stored encrypted, plus a hash for lookup.

**Done when:** e2e tests cover the match and mismatch cases, invalid IBAN, an IBAN belonging to someone else, and a level upgrade via a fake webhook.

### Phase 11: Policy engine, wallet and pockets API (B)

**Prerequisites:** P5, P10. **Covers:** audit §1b and A1.
**Tasks**
- `policy/`: a pure `evaluate(context, intent) → Allowed | Denied{code, params}` that ports every branch of `check()`, plus the branches the client skipped (convert limits, schedules, split, gift redeem).
  - Its inputs are loaded server-side: migration stage, feature flags, freezes, pocket lock (server clock), KYC, verified bank, daily usage (Tehran day), asset rules and available balance.
  - Unit tests are table-driven, one per code.
- `allowedActions` computation for each holding and pocket.
- Endpoints:
  - `GET /assets`, `GET /wallet` (totals computed server-side, with `countsInTotal`) and `GET /pockets`.
  - `POST /pockets`, `PATCH /pockets/{id}` (name, colour, goal) and `POST /pockets/{id}/lock`, which is irreversible and requires step-up.
  - `GET /transactions` (cursor, filters, owner-scoped) and `GET /transactions/{ref}`.
- Default pockets are created on user creation.
- The transaction ref generator uses a CSPRNG with a human-friendly `KF-` format and a uniqueness constraint.

**Done when:** every `check()` branch from the audit table has a unit test, IDOR tests pass on every read, and a locked pocket rejects a move with `POCKET_LOCKED {until}`.

### Phase 12: Client API foundation (C)

**Prerequisites:** P3, P6, P11. **Covers:** audit Phase 3 items 1–3 for reads.
**Tasks**
- `lib/api/client.ts` (`openapi-fetch` with credentials, CSRF, Idempotency-Key, timeout, `ApiError`, 401 → `/login`, no automatic POST retry).
- TanStack Query with `useMe`, `useWallet`, `usePockets`, `useTransactions` and `useAssets`.
- Real OTP login, logout with `queryClient.clear()`, and `Shell` gating on `GET /me`.
- Read pages switch to the API: home, assets, pockets, activity, activity detail, notifications (empty state until P24), settings, banks and verify.
- The `store.tsx` mutators that remain are marked `@deprecated temp` and get removed phase by phase.
- Nothing sensitive is left in `localStorage`.
- `AmountInput` emits a minor-unit string via `fa-kit`.

**Done when:** you can sign in through the fake SMS (the code is shown in the backend dev log only), see a real empty wallet, and the devtools Application tab shows only the HttpOnly cookie.

### Phase 13: Admin — support and users (A, B)

**Prerequisites:** P8, P11.
**Tasks**
- Admin API:
  - `GET /admin/users?q=` (phone, national ID hash, id, ref) and `GET /admin/users/{id}` (all 360 sections).
  - `POST /admin/users/{id}/reveal {field, reason}`, which is audited.
  - `GET /admin/transactions/{ref}`, including the operation and its read-only ledger postings.
  - `GET /admin/users/{id}/sessions` and `DELETE` for a forced logout (audited).
- Admin UI: users list and search, the User 360 tabs (§6.4), transaction lookup and global search in the top bar.
- Disputes, minimal version: the admin queue and status workflow on the `disputes` table (migration). The customer side comes in P24.

**Done when:** a support user can find a user by phone, sees masked PII, a reveal requires a reason and appears in `audit_log`, and an auditor role can view but not reveal.

### Phase 14: Maker-checker framework and adjustments (B, A)

**Prerequisites:** P13. **Covers:** A14.
**Tasks**
- `approval_requests` and `approval_decisions`.
- An `ApprovalHandler` registry (`type`, zod payload schema, `requestPermission`, `approvePermission`, `execute(tx, payload)`, `describe(payload)` for the Persian diff). Execution runs **inside** the approving transaction and is idempotent by request id.
- Server rules: maker ≠ checker, a permission check for each step, expiry, the maker can cancel, and a reason is required on reject.
- First handlers:
  - `ledger.adjustment` (to or from `suspense`, with a mandatory reason and ticket).
  - `ledger.reversal` (reverses a whole transaction).
  - `staff.role_change` (retrofit from P7).
  - `staff.totp_reset`.
- Admin UI: approvals inbox with three tabs, a request form for adjustments, a diff view and approve/reject dialogs with a reason. Pending counts appear in the sidebar badge.

**Done when:**
- e2e tests pass: self-approval → `APPROVAL_SELF_FORBIDDEN`, approval of an expired request rejected, approval executes exactly once under a double click, and an adjustment shows up in the user's statement.

### Phase 15: Top-up via the payment gateway, Zarinpal (B, C)

**Prerequisites:** P11, P12. **Covers:** the `topup` row of audit §1c.
**Done before Phase 14** (decided 2026-12-05): nothing here needs maker-checker. A payment that would need staff correction stops at status `needs_review` with an audit row; the staff tools for it come later.
**As built:** the gateway is Zarinpal (Q1). A mismatch is not reversed: verification fails, so nothing is credited and the gateway returns unverified money by itself; `reverse.json` (30 minutes, registered server IP) is not used. See "Top-up" in `backend/CLAUDE.md`.
**Known gaps:** no staff screen or action for `needs_review` top-ups (find them in the customer's activity log or the database; a correction needs P14); the gateway fee is stored but not posted until reconciliation (P18); payment is not restricted to the customer's own card; no circuit breaker flips a product outage when the gateway is down; the customer has no list of their pending top-ups (only the return page of each); a payment that succeeds after its top-up was closed is credited even if the day's limit has meanwhile been used, or the account was suspended meanwhile (it cannot be spent).
**Tasks**
- `PaymentGateway` port with a fake (a hosted fake-PSP page served by the backend in dev only, with ok/cancel/pending/fail buttons that replace the demo gateway scenario) and one real Shaparak IPG adapter.
- Flow:
  1. `POST /topups {pocketId, amount}` → `operations` row + PSP token → `{redirectUrl}`.
  2. The callback endpoint never trusts query params. It verifies with the PSP server-to-server and checks the amount and terminal.
  3. Ledger: `psp_clearing → user free`. Settle, or reverse on mismatch.
  4. `GET /topups/{id}` for polling.
  5. A worker queries PSP inquiry for stuck pending top-ups. A late success after a timeout is handled.
- Round-up and split hooks are a placeholder interface (implemented in P25).
- Client: `/topup` redirects to the PSP, and `/topup/return` polls and shows the receipt or pending state.

**Done when:** e2e tests pass for success, user cancel, verify failure → no credit, duplicate callback → a single credit, and a stuck pending resolved by the worker. A Playwright happy path runs through the fake PSP.

### Phase 16: Quotes, internal move, convert (B, C)

**Prerequisites:** P15.
**Tasks**
- `quotes/`: a `PriceFeed` port (fake with a controllable rate, real TBD) and a fee calculator from `fee_schedules` (basis points, banker's rounding is **not** used, rounding direction always in the house's favour and documented).
- `POST /quotes`. Quotes expire after 60 s by default, are single-use and bound to the owner and params.
- `POST /transfers` (pocket → pocket with no quote, but lots and lock state carried over).
- `POST /conversions {quoteId}` (rial ↔ USD ↔ crypto ↔ stable). Ledger legs go through `fx_treasury` per asset, and the fee goes to `fee_revenue`.
- Crypto and USD stay behind feature flags until Q3 in §10 is answered.
- Client: `/move`, `/pockets/[id]/move`, `/convert` and `/crypto` through `OperationFlow` with a server quote, an expiry countdown from `expiresAt` and a re-quote option.

**Done when:** e2e tests cover an expired quote → `QUOTE_EXPIRED`, a param mismatch → `QUOTE_MISMATCH`, a double submit → one conversion, and limits applied to conversions (the bug from audit §1b is fixed). The ledger balances per asset.

### Phase 17: Withdrawals and payouts (B, C)

**Prerequisites:** P16, P9, P10.
**Tasks**
- `POST /withdrawals {quoteId, bankAccountId}` with step-up, a verified bank and limits. The ledger holds funds `free → blocked`, then enqueues the payout.
- `PayoutRail` port with a fake (success/bounce controls) and a real adapter (bank API or Finnotech/Jibit transfer).
- On success: `blocked → payout_in_flight → bank_settlement`. On bounce: reverse to `free` with a `returned` status and a notification.
- Cut-off times and rail choice (Paya/Satna/Pol by amount and time) are configured in `catalog`.
- Client: `/withdraw` through `OperationFlow` + `StepUpDialog`.

**Done when:** e2e tests cover the bounce path restoring the balance, step-up required, an unverified bank → `BANK_UNVERIFIED`, and a daily limit across two withdrawals that straddle Tehran midnight (fake clock).

### Phase 18: Admin — reconciliation (A, B)

**Prerequisites:** P15, P17, P14.
**Tasks**
- `recon_runs` and `recon_items`.
- Importers for the PSP settlement file or API and the bank statement (CSV/Excel parsers with strict schemas). Charisma, Amian and Kariman importers are stubs filled in by their phases.
- Matching engine (by ref, amount and date window) produces matched, unmatched-ours and unmatched-theirs items, and amount differences.
- Resolution creates a maker-checker request (`recon.resolve` → adjustment handler).
- A daily scheduled run.
- Admin UI: مغایرت‌گیری dashboard per counterparty per day, an item list and resolution.

**Done when:** a fixture file with one missing and one mismatched item produces exactly those two exceptions, and resolution goes through approval.

### Phase 19: Admin — compliance and audit viewer (A, B)

**Prerequisites:** P14.
**Tasks**
- Alert rules (SQL or workers on the outbox): many top-ups just under a limit in one day (structuring), withdrawal soon after a top-up, velocity, and first-time large amounts. Thresholds come from `catalog`.
- `compliance_alerts` with assignment, notes and outcome.
- Freezes:
  - Freeze and unfreeze are maker-checker handlers. They move funds `free ↔ blocked`, either for a specific amount or the whole account, with a `freeze_id`.
  - The policy returns `FUNDS_FROZEN`, and the customer sees only the generic message.
- Audit viewer: filters (actor, action, target, date range in Jalali), hash-chain verification status, and a safe CSV export.
- Admin UI for alerts, freezes and audit.

**Done when:** a freeze blocks a withdrawal with `FUNDS_FROZEN`, an unfreeze restores it, both appear in the audit trail, and a tampered audit row is flagged by verification.

### Phase 20: Gold and funds via Charisma (B, C)

**Prerequisites:** P16, P18.
**Tasks**
- `FundGateway` port with a fake and a **Charisma** adapter: NAV feed, issuance (صدور) and redemption (ابطال) orders, order status, and T+n settlement.
- Subscription: rial `free → blocked`, order sent, then the units are credited `pending` and become `free` on confirmation. Redemption is the reverse.
- Physical-gold asset (`gold`, grams, 3 decimals) vs. the gold-fund unit (`fund-gold`). The model depends on Q4 in §10. If it is fund-only, the `gold` asset is hidden.
- Charisma recon importer.
- Client: `/gold`, `/assets/[id]/trade` with a real quote (NAV-based) and pending-order states.

**Done when:** a subscription and redemption round trip works against the fake with T+1 settlement on the fake clock, recon matches the fake Charisma report, and an expired quote is rejected.

### Phase 21: Amian investments and profits (B, C)

**Prerequisites:** P16. Details come with the Amian contract (D8).
**Tasks**
- `AmianGateway` port with a fake: projects list, invest order, and profit-distribution feed.
- `POST /investments {quoteId}` creates token units in `locked` lots with an `unlock_at` from the asset rules (server clock). A worker unlocks lots when they mature.
- Profits are credited as `claimable`. `POST /profits/{id}/split` and `/claim` work against claimable balances. Debt tokens convert to rial at maturity.
- Client: invest flows, pocket pages and the claimable banner.

**Done when:** lots unlock exactly at `unlock_at` on the fake clock, a split totals 100% or less (server validation), and claimable → free is idempotent.

### Phase 22: Kariman donations and waqf (B, C)

**Prerequisites:** P16.
**Tasks**
- `KarimanGateway` with a fake: plans with raised/need figures and the verified flag, donation receipts.
- `POST /donations {quoteId, planId, kind: charity|waqf}`. The fee is applied correctly (this fixes audit §1c `give`: tokens on the **net** amount). Donation and waqf tokens are non-transferable (policy) and `countsInTotal: false`.
- Client: `/give` with impact data from the API.

**Done when:** gross = net + fee holds exactly in the ledger, a transfer of a waqf token is rejected with `ASSET_RULE`, and plans come from the API.

### Phase 23: QR payments and gifts (B, C)

**Prerequisites:** P16, P9.
**Tasks**
- Merchants registry (admin-managed later). The QR payload is signed (HMAC or Ed25519) with the merchant id, an optional amount and an expiry. `POST /qr-payments {qrPayload, amount}` verifies the signature and the merchant status.
- Gifts:
  - `POST /gifts` uses a CSPRNG code (stored only as a hash), holds funds in `gift_liability` and has an expiry. Step-up applies above a threshold.
  - `POST /gifts/redeem` is rate-limited per user and IP, forbids self-redeem and is idempotent.
  - A worker refunds expired gifts.
- Client: `/pay`, `/scan` (camera via `Permissions-Policy camera=(self)` on that route only) and `/gift`.

**Done when:** a forged QR is rejected, a gift is redeemed exactly once under a race, an expired gift is refunded, and the redeem rate limit triggers.

### Phase 24: Notifications and disputes, customer side (B, C)

**Prerequisites:** P13.
**Tasks:**
- A `notifications` table fed from outbox events (top-up done, withdrawal bounced, profit ready, schedule upcoming, and so on). There is a Persian template per event.
- In-app endpoints are `GET /notifications` and `POST /notifications/read`.
- Optional SMS per event type, with user preferences.
- Disputes: `POST /disputes {transactionRef?, subject, body}`, `GET /disputes` and the thread with staff replies (from P13's admin queue).
- Client: notifications page with an unread badge, a dispute entry point from `activity/[id]` and the migration report.

**Done when:** a bounced withdrawal produces exactly one notification, and a dispute created by a customer appears in the admin queue, where a staff reply is visible to the customer.

### Phase 25: Automations — schedules, round-up, split (B, C)

**Prerequisites:** P16, P22, P24.
**Tasks**
- `schedules` CRUD: weekly or monthly, with the next run computed in Tehran time. Jalali month boundaries are **not** used for "monthly" unless decided otherwise. Decide this in-session and document it.
- BullMQ repeatable jobs. Each occurrence uses the key `schedule:<id>:<yyyy-mm-dd>` as its idempotency key, and the policy is evaluated on each run. On failure, the user is notified and the schedule is not retried in a loop.
- Round-up on card/QR payments, with the amount computed in the quote. Split on top-up credit, with the rules validated server-side.
- Client: the `/auto` page. Delete `runSchedule` from the store.

**Done when:** a schedule runs exactly once per occurrence across a worker restart, a policy denial is notified, and a split over 100% is rejected.

### Phase 26: Organizations (B, C, A)

**Prerequisites:** P14, P21, P22. **Covers:** A16.
**Tasks**
- `orgs`, `org_members` and `org_roles` (مدیر, مدیر مالی, گزارشگر). Invitations are by phone and need OTP acceptance.
- Org pockets owned by `owners(kind=org)`.
- Org withdrawals and profit distribution need org-level two-person approval (reusing the maker-checker engine with an org scope).
- Batch profit distribution to investors is a long-running job with progress.
- Usage reports are published to investors and donors.
- Client: `/org` gated by `allowedActions`.
- Admin: org verification and the org overview.

**Done when:** a reporter role can't withdraw (403), an org withdrawal needs a second org member, and a batch distribution is idempotent per investor.

### Phase 27: Admin — configuration and reports (A, B)

**Prerequisites:** P14 and the feature phases that own each config.
**Tasks**
- Admin config UI for assets and rules, fee schedules, KYC limits and product availability (feature flags). Each change is a versioned row with `effective_from`, created through a maker-checker handler, with a diff view.
- Reports: materialized views refreshed by a job (active users, volume by type, fee revenue, success rate, migration %, multi-product %).
- KPI dashboard with charts.
- CSV/XLSX export, safe against formula injection.

**Done when:** a fee change takes effect only after approval and only from `effective_from` (quotes before and after are tested), and the KPI numbers match fixture SQL.

### Phase 28: Amian migration (B, C, A)

**Prerequisites:** P21, the Amian contract, and P18. **Covers:** A6, A17.
**Tasks**
- `AmianGateway` real adapter for account lookup and ownership proof (OTP on the Amian-registered phone), snapshots and the read-only cutover call.
- Server-driven stages (`linked → display → scheduled → moving → verify → done | rolledback`) per `migration_accounts`.
- Moving runs in a worker:
  1. Freeze the Amian side.
  2. Take a snapshot.
  3. Post opening balances from `migration_opening` with lots and unlock dates preserved.
  4. Reconcile before and after, rolling back on mismatch.
- The policy returns `ACCOUNT_READ_ONLY` until `done`.
- `POST /migration/confirm` and dispute on mismatch.
- Admin: cohorts, scheduling, progress, per-account recon and rollback (maker-checker).
- Client: `/migration` from the server state.

**Done when:** a mismatch fixture triggers an automatic rollback with no customer balance left behind, the opening balances match the snapshot to the minor unit, and read-only is enforced during `moving`.

### Phase 29: Client cleanup and end-to-end suite (C, A)

**Prerequisites:** all feature phases.
**Tasks**
- Delete `lib/store.tsx`, `lib/seed.ts`, `check()` and the domain types replaced by the contracts. Run the audit §4 Phase 3 grep checks.
- Playwright suites for client and admin against a real backend with fake providers (`docker`-free: CI service containers). Cover every error code and run axe on every page.
- Sentry or equivalent error monitoring with PII scrubbing on both front-ends.

**Done when:** the audit's Phase 3 and Phase 4 verification lists pass and the e2e suite is green in CI.

### Phase 30: Hardening and launch readiness (F)

**Prerequisites:** P29. This may take two sessions.
**Tasks**
- Load test the ledger and hot endpoints (k6). Targets: p95 under 300 ms at the expected peak, no deadlocks, and serialization retries within budget.
- Security review:
  - `/security-review`, plus a dependency audit.
  - Session, CSRF and CSP review.
  - IDOR sweep.
  - Rate-limit review.
  - Secrets management (no secrets in env files on disk in production; Windows DPAPI or a vault).
- Postgres operations: PITR (WAL archiving), nightly base backups, a restore drill, `pg_stat_statements` and slow-query logging.
- Deployment: production topology (decide Windows services via NSSM/IIS ARR vs. Linux). TLS, HSTS preload, separate admin hostname on the internal network or VPN, and the log pipeline.
- Runbooks (Persian and English): stuck top-up, bounce spike, PSP outage (feature flag), recon mismatch, key rotation and staff offboarding.
- Data retention and privacy review (national ID, KYC documents).

**Done when:** a restore drill succeeds, the load test meets its targets, there are no high or critical findings open, and the runbooks are reviewed.

---

## 9. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| The Memurai licence isn't suitable for production, or Redis can't run on the production Windows host | Sessions and queues block | The Phase 0 spike checks it. `RedisModule` sits behind an interface, and Postgres-backed sessions plus pg-boss are the fallback (see D5). |
| PSP, Charisma, Finnotech/Jibit or Amian contracts are delayed | Feature phases stall | Fakes first, so every phase is done against a fake. The real adapter is a separate, small task. |
| "Everything in the demo" makes the first release long (about 31 sessions) | Late feedback | Run a staging pilot after P17 with internal users (rial wallet + admin support, finance and maker-checker). |
| Regulatory status of crypto, USD custody and physical gold | Legal exposure | These are behind feature flags and default off until Q3/Q4 are answered. |
| Rounding and fee disputes | Customer complaints, recon noise | One fee calculator with a documented rounding direction, and invoice rows exactly as posted to the ledger. |
| A single maintainer builds with Claude Code | Drift from the rules | CLAUDE.md rules, lint boundaries, CI gates, contract drift check and CODEOWNERS on money and auth paths. |
| Bidi bugs (mixed Persian and Latin, numbers, IBANs) | Mis-read amounts or IBANs | `Ltr`/`bdi` components in `fa-kit`, Playwright screenshot checks for key screens. |

---

## 10. Open questions

None of these block the phases before the one listed.

| # | Question | Needed by |
|---|---|---|
| Q1 | ~~Which Shaparak PSP, and settle-required or auto-settle?~~ **Answered 2026-12-05:** **Zarinpal** (a payment facilitator), one merchant id, with explicit verification (`auto_verify: false`). | P15 (done) |
| Q2 | **Payout rail**: direct bank API (which bank?), or Finnotech/Jibit transfer? Do Paya/Satna cut-offs matter for the UX? | P17 |
| Q3 | Are **crypto and USD** in scope legally for launch? (The demo's own note says crypto is outside the PRD.) Who is the counterparty or treasury? | P16 |
| Q4 | **Gold**: Charisma gold fund units only, or also physical/melted gold (طلای آب‌شده) from another provider? Which other funds (fixed income, inflation-protection) go through Charisma? | P20 |
| Q5 | **Kavenegar vs. another SMS** provider: final choice and sender line, plus OTP templates approved by the provider? | P6 (fake is fine until then) |
| Q6 | **Finnotech or Jibit**: which one is contracted, and for which services (Shahkar, IBAN inquiry, face match, transfers)? | P10 |
| Q7 | **Amian API**: auth method, endpoints for account lookup, snapshot, freeze and profits; cohort size; cutover window. | P21, P28 |
| Q8 | **Qatreh/Kariman** integration: is it a shared ledger, an API, or does Kariman become a product inside Amin? | P22 |
| Q9 | **Production hosting**: the same Windows Server, a different Windows host, or Linux? Domains for client, admin and API? | P30 (P0 for CI parity) |
| Q10 | **Real limits and fees** (all current values are placeholders), and the regulator's KYC tier rules. | P11 (placeholders are seeded and flagged) |
| Q11 | **Staff roster and the actual role split**: who are the makers and checkers in finance and compliance? | P14 |
| Q12 | **Regulatory reporting** (e.g. suspicious-transaction reports to the FIU, data-retention periods). | P19, P30 |
| Q13 | Does "monthly" in schedules mean the Jalali month or a 30-day interval? | P25 |

---

## Progress tracker

| Phase | Title | Track | Status | Commit |
|---|---|---|---|---|
| 0 | Repo foundations | F | ☑ | 49f38b4 |
| 1 | Client: remove dangerous surface | C | ☑ | 2701104 |
| 2 | Client: layout & UI primitives | C | ☑ | 916e002 |
| 3 | Client: OperationFlow | C | ☑ | 0dc5126 |
| 4 | Backend platform | B | ☑ | 3e15156 |
| 5 | Domain schema & ledger v2 | B | ☑ | 6566dae |
| 6 | Customer identity (OTP, sessions) | B | ☑ | 6acc306 |
| 7 | Staff identity, RBAC, admin audit | B/A | ☑ | 285d945 |
| 8 | Admin app scaffold | A | ☑ | f596a45 |
| 9 | Passkeys & step-up | B/C | ☑ | 33e88ca |
| 10 | KYC & bank accounts | B | ☑ | 5ef1eca |
| 11 | Policy engine, wallet & pockets API | B | ☑ | af2591e |
| 12 | Client API foundation | C | ☑ | f32fa2d |
| 13 | Admin: support & users | A/B | ☑ | dd53bb4 |
| 14 | Maker-checker & adjustments | B/A | ☐ | |
| 15 | Top-up via Zarinpal (done before 14) | B/C | ☑ | 101dcba |
| 16 | Quotes, move, convert | B/C | ☐ | |
| 17 | Withdrawals & payouts | B/C | ☐ | |
| 18 | Admin: reconciliation | A/B | ☐ | |
| 19 | Admin: compliance & audit viewer | A/B | ☐ | |
| 20 | Gold & funds (Charisma) | B/C | ☐ | |
| 21 | Amian investments & profits | B/C | ☐ | |
| 22 | Kariman donations & waqf | B/C | ☐ | |
| 23 | QR payments & gifts | B/C | ☐ | |
| 24 | Notifications & disputes (customer) | B/C | ☐ | |
| 25 | Automations | B/C | ☐ | |
| 26 | Organizations | B/C/A | ☐ | |
| 27 | Admin: config & reports | A/B | ☐ | |
| 28 | Amian migration | B/C/A | ☐ | |
| 29 | Client cleanup & E2E suite | C/A | ☐ | |
| 30 | Hardening & launch readiness | F | ☐ | |

**Dependency summary:** 0 → {1→2→3}, {4→5→{6,7}}.
- 7 → 8. 6 → {9, 10}. {5, 10} → 11.
- {3, 6, 11} → 12. {8, 11} → 13 → 14.
- {11, 12} → 15 → 16 → 17. {15, 17, 14} → 18. 14 → 19.
- 16 → {20, 21, 22, 23}. 13 → 24. {16, 22, 24} → 25. {14, 21, 22} → 26.
- 14 → 27. {21, 18} → 28. All → 29 → 30.
- **Staging pilot after 17.**

## Session log

| Date | Phase | Summary | Follow-ups |
|---|---|---|---|
| 2026-11-28 | — | Analysis and this plan written. Decisions D1–D12 recorded. | Answer the open questions Q1–Q13 as contracts arrive. |
| 2026-11-28 | 0 | Repo foundations. Node 26.13.1 was already installed at `C:\Program Files\nodejs` (User PATH only; not in the agent shell, so no install needed). npm workspaces (`client`, `backend`, `packages/contracts`, `packages/fa-kit`), one root lockfile, exact version pins, `.nvmrc` (26) + `engines` (>=24). ESLint flat config + Prettier (one-time reformat of client/backend code, formatting only), `noUncheckedIndexedAccess` on in client, `allowJs` removed. Root `typecheck`/`lint`/`test`/`build` scripts. `.github/workflows/ci.yml` (Postgres 17 + Redis 7 services; format, typecheck, lint, test, build; gitleaks, `npm audit --omit=dev --audit-level=high`, jscpd warning-only), Renovate, CODEOWNERS, root README + CLAUDE.md. Local gate passed: typecheck, lint (0 errors), 20/20 tests, build, audit 0 vulns. **D5 / BullMQ spike:** Memurai not installed (can't be installed on this Windows Server; production is Linux). Spike script `backend/scripts/spike-bullmq.ts` is written but **not run**; result pending from the developer's Ubuntu machine (`npm run spike:bullmq -w amin-backend`). Record the outcome here; if it fails, open the D5 fallback. **Lint debt (set to warn, fix in Phases 1-3):** client 85 warnings: 44 `no-non-null-assertion`, 12 `react-hooks/use-memo` (operation pages), 10 `react-hooks/set-state-in-effect`, 6 `react-hooks/static-components` (Art3D), 1 `react-hooks/purity` (migration page), 1 `no-unused-vars` (topup), 10 `jsx-a11y` (DemoPanel, Shell, AutoSettings, login autofocus). Backend 5 `no-non-null-assertion` (ledger.service.ts, ledger int spec). | Run the BullMQ spike on Ubuntu and log it. Confirm CI is green on the push to `dev`. Branch-per-phase and PRs dropped by decision (2026-11-28): all phases go straight to `dev`. Install the Renovate app. Decide the local Redis story before Phase 4. |
| 2026-11-28 | 1 | Client: removed the dangerous surface. Deleted `DemoPanel`, the "سناریوهای نمایشی" menu items (AccountMenu, profile), `setScenario`/`reset`/`settlePending`, the `Scenario` type and `state.scenario` (the scenario branches in `check()`, `topup`, `withdraw`, home, pocket page and settings were simplified to the normal path), the "any code accepted" hint, `app/admin` and its nav entries (requirements already in §6). Seed `version` bumped 10 -> 11. Added `src/proxy.ts` (per-request nonce CSP: `frame-ancestors 'none'`, `connect-src` = API origin only; root layout awaits `connection()` so all pages render dynamically), static headers in `next.config.ts` (HSTS, nosniff, Referrer-Policy, Permissions-Policy with `camera=()`, COOP, X-Frame-Options) and `poweredByHeader: false`. `src/lib/env.ts` (zod, required, no fallbacks, imported by `next.config.ts` so a bad env fails the build; `PRODUCT_SITES` localhost fallback removed; `.env.example` added and the three `NEXT_PUBLIC_*` vars set in CI). `src/lib/safe-href.ts` (used for `Notice.href` and `Block.action.href`), `src/lib/csv.ts` (every field quoted, formula prefixes neutralized; used by the activity export). Added `zod` 4.6.7 to `client`. Verified on `next start`: nonce CSP, HSTS, nosniff, Referrer-Policy present and no `X-Powered-By`; demo/admin strings absent from `.next/static`; `/admin` returns 404; root typecheck/lint/test/build pass. **Choices to note:** `style-src-attr 'unsafe-inline'` is allowed because React server-rendered `style=""` attributes cannot carry a nonce (attributes cannot run script; `style-src` itself is nonce-only in production). **Lint debt left (all still `warn`, none promotable yet):** client 83 warnings: 44 `no-non-null-assertion`, 12 `use-memo`, 10 `set-state-in-effect`, 6 `static-components`, 1 `purity` (migration), 1 `no-unused-vars` (topup `Field`), plus 7 `jsx-a11y` (Shell 4, login autofocus 1, AutoSettings label 1, Deck 1; DemoPanel's 3 are gone with the file). | Phase 2 should clear the remaining `jsx-a11y` warnings (Shell menu, Deck, AutoSettings, login) and then promote them to `error`. Write the admin brief into `admin/` in Phase 8. Camera permission becomes `camera=(self)` when QR scanning is real. CI result for this push is recorded below once seen. |
| 2026-11-29 | 2 | Client: layout and UI primitives. Pages moved into `(public)` (landing, login with `LoginGate`) and `(app)` (`AppShell` layout) route groups; added `error.tsx`, `global-error.tsx`; `not-found` wrapped in `AppShell`. `components/ui.tsx` split into `components/ui/*` (Button/LinkButton/TextButton/IconButton, Card, Field with fieldset `group` mode + TextInput/Select/AmountInput, SegmentedControl+SegmentedPanel as ARIA tabs with arrow keys, Switch, ChipGroup, SwatchPicker, ProgressBar, ListRow/KeyValueList, Banner/Pill, Empty/Page/PageHead/Section, Dialog/Drawer on native `<dialog>`, ActionTile, ChoiceRow/RadioCards, Deck, Success) plus `README.md`; domain parts in `features/{operations,wallet,activity,pockets,assets,auth,shell,gift}`. Deduplicated tabs, switches, chips, swatches, progress bars, action tiles, holding selects, `pName`, account nav (`lib/nav.ts`; menu and profile lists still intentionally differ via `on`), tx metadata (`features/activity/tx-meta.ts`). Hex literals replaced by `@theme static` tokens (Art3D, Logo, Brand excluded from the rule: illustration art). Formatting moved to `packages/fa-kit`, re-exported by `lib/format.ts` (`transpilePackages`); pocket colours in `lib/pocket-colors.ts`. ESLint: boundaries for `components/ui`, `app/**` (no raw button/input/select, no hex, no `lib/api/client`) and `features/**` (no hex). **All six `jsx-a11y` rules promoted to `error`, zero left** (Shell sheet now a real dialog, Deck uses native listeners, login code input focused via ref, AutomationSettings slider has a label). Verified with headless Chrome against a build of the previous commit: all 30 routes desktop and mobile pixel-compared; only differences are clock minutes in timestamps, plus the settings 2FA control. **Deliberate visual change:** the settings "ورود دومرحله‌ای" checkbox is now a `Switch` (it is a non-functional placeholder, audit A9). Small non-visual changes: radios in give now share a `name` (arrow keys work), form labels are real `htmlFor` labels. Gate passes; jscpd (CI settings) 0 clones before and after; at `--min-tokens 50` client duplication fell from 88 lines (0.67%) to 60 (0.45%). **Lint debt left (all `warn`):** client 69 warnings: 41 `no-non-null-assertion`, 12 `use-memo` (operation pages, Phase 3), 9 `set-state-in-effect`, 6 `static-components` (Art3D), 1 `purity` (migration `Date.now`). Not done, left for later phases: replacing `useQueryParam` with `useSearchParams`, ids instead of name strings for pockets/transactions. | Phase 3 builds `OperationFlow` on these primitives and clears `use-memo`. CI confirmed green on `dev`. |
| 2026-11-29 | 3 | Client: OperationFlow. New `features/operations/`: `useOperation` (form -> review -> done state machine; one `crypto.randomUUID()` per intent via `lib/idempotency.ts`, kept on a refused/failed retry, replaced on edit, quote refresh and success; synchronous double-submit guard; optional `quoteSeconds` expiry countdown), `OperationFlow` (form, review/invoice, blocked-before-form, blocked-at-review, expired, refused-by-server, receipt, failed/returned and custom result states; pages supply only `form`, `invoice`, `done`, plus `gate`/`problem`/`frame`), `Invoice` (+`busy`), `Receipt`, `Blocker`, and `problem-messages.ts` as the only place error codes become the three-part Persian copy. `check()` now returns `{ ok: false, problem }` with codes from §5 (`ACCOUNT_READ_ONLY`, `FUNDS_FROZEN`, `POCKET_LOCKED`, `KYC_REQUIRED`, `BANK_UNVERIFIED`, `DAILY_LIMIT`, `ASSET_RULE`, `INSUFFICIENT_FUNDS`); store `Result` failures are problems too. Added codes outside the §5 list (the plan says "and so on"): `QUOTE_EXPIRED`, `PAYMENT_FAILED`, `PAYOUT_RETURNED`, `GIFT_CODE_INVALID`, `GIFT_CODE_USED`; `PRODUCT_UNAVAILABLE` has copy but nothing raises it yet except `useOperation` for an unexpected throw. All 11 pages (withdraw, topup, move, convert, gold, pay, scan, gift, give, assets/[id]/trade, pockets/[id]/move) are on `OperationFlow` and contain no hand-built `Block` objects; the `Block` type and `newKey`/`useMemo(newKey)` are gone. AutomationSettings now mints a fresh key per split click (it previously shared one key, so every split after the first replayed the first). `react-hooks/use-memo` is promoted to `error` (0 left). Vitest 5.1.2 + Testing Library + jsdom added (exact pins); `npm test` at the root now runs 61 client tests: `useOperation` (keys, steps, double submit, expiry), every `OperationFlow` state, `problemMessage` for every code, `check()` codes, and real topup/withdraw/gift pages against the real store. Gate passes (typecheck, lint 0 errors, 61 client + 20 backend tests, build). **Deliberate small changes:** the pocket-out "locked" message now uses the same copy as `check()` (it said "تا … قفل کرده‌اید" without «خودتان» and "برداشت آزاد می‌شود"); convert rules (not convertible, locked) moved into `check()` under `op: "convert"` and the trade page uses a new `op: "trade"` so it is unaffected; empty invoice terms are no longer rendered as blank bullets; trade page derives its target instead of syncing it in an effect; topup still skips the review step when `check()` has no problem (as before). Not verified in a browser this session (no pixel comparison); see the click-through list given to the developer. **Lint debt left (all `warn`):** client 28 warnings: 14 `no-non-null-assertion` (store.tsx 10, pockets/[id] 2, LoginForm 1, PocketCard 1), 7 `set-state-in-effect` (pockets page, Brand, Deck, use-default-source, store provider, use-count-up, use-query-param), 6 `static-components` (Art3D), 1 `purity` (migration `Date.now`). Backend 5 `no-non-null-assertion` unchanged. **Found, not changed (outside Phase 3):** `client/tsconfig.json` still has `allowJs: true` and no `noUncheckedIndexedAccess`, although Phase 0 and `client/CLAUDE.md` say they were changed; turning the latter on needs its own pass. | Phase 12 replaces the `quoteSeconds` browser countdown with the API `expiresAt`, and the store with the API client. Convert has no review-time `check()` (daily limit, funds) as before; Phase 16 should add it with the server quote. CI confirmed green on `dev`. |
| 2026-11-29 | 4 | Backend platform. **Dual listener (D2):** `main.ts` boots `PublicModule` (`PORT`) and `AdminModule` (`ADMIN_HOST:ADMIN_PORT`, default `127.0.0.1:4001`) from the shared `bootstrap.ts` (`createApp`/`configureApp`), each with its own module graph, CSRF cookie, CORS origin and OpenAPI document; verified against the built app that `/admin/health` answers only on the admin port and `/health` only on the public one. **`platform/`:** `errors` (code catalog with every §5 code, `DomainError`, `ProblemFilter` -> RFC 9457 `{type,title,status,code,params,requestId}`; ledger errors now extend `DomainError`; unknown errors are an opaque 500), `http` (`@Endpoint` = one zod declaration for validation + OpenAPI, `@Mutation`/`@NoIdempotency(reason)`/`@SkipCsrf(reason)`, `ValidationInterceptor` -> `400 VALIDATION` with `body.x`/`query.x`/`params.x` paths, request id in/out, pino redaction list, query strings dropped from request logs), `clock` (`Clock`/`FakeClock`, Tehran day helpers), `redis` (lazy ioredis) and `queue` (`JobQueue` port, `BullJobQueue`, `InMemoryQueue` fake), `idempotency` (migration `0002_http_idempotency.sql`; interceptor requires a UUID v4 `Idempotency-Key` on `@Mutation()` routes, replays with `Idempotent-Replayed: true`, `409 IDEMPOTENCY_KEY_REUSED` / `IDEMPOTENCY_IN_PROGRESS`, 24 h TTL, stale in-progress rows taken over after 60 s, failed requests release their key), `csrf` (`GET /csrf` + `/admin/csrf`, HMAC token bound to an HttpOnly SameSite=Strict cookie, Origin/Sec-Fetch-Site check, global guard), `openapi` (own builder over zod 4 `z.toJSONSchema`, no new dependency; `listRoutes`/`routeViolations` enforce the route rules in a test). Rate limit now takes the Redis store (fails closed when Redis is down). **Contracts:** `npm run contracts` writes `packages/contracts/openapi.{public,admin}.json` and `src/{public,admin}.ts` (openapi-typescript 7.13.0); `npm run contracts:check` (CI step) fails on drift. **e2e harness:** `backend/test/app.e2e.ts` (real adapter + plugins via `fastify.inject`, `FakeClock`, in-memory queue, `TransactionalDb` rolled back per test, test-only routes). 72 backend tests pass (20 before): problem+json shape, request id, validation, CSRF (missing/foreign origin/tampered/cross-audience/skip), listener isolation, 429, idempotent replay, key reuse, in-progress, expiry, stale takeover, scope separation. **Choices to note:** (1) used zod-native JSON Schema instead of `nestjs-zod`/`zod-openapi` (zod 4 does it natively); (2) `http_idempotency.scope` is a text column (`principalId ?? anon`), not `owner_id`, because `owners` arrives in Phase 5, and session guards must set `request.principalId`; (3) only successful responses are stored, a failure releases the key; (4) under Jest only, `@fastify/middie` is replaced by `test/shims/middie.cjs` (its path-to-regexp 9 is ESM-only) and tests run with `--experimental-vm-modules` and `maxWorkers: 1` (`@fastify/cookie` uses a dynamic import; DB specs share `amin_test`); (5) the CSRF token is tied to its own cookie until sessions exist (Phase 6 should bind it to the session id); (6) `bullmq`/`ioredis` moved from devDependencies to dependencies and `pino` 10.4.0 added (same version Fastify uses). **Not run on this server (no Redis):** `test/redis.int.spec.ts` (BullMQ round trip/dedupe/retry, rate-limit counters shared across two app instances) is gated on `REDIS_URL_TEST`; CI sets it against its Redis 7 service, and the run for `3e15156` (verify, security, duplication) is green, so those ran there. Still unrun anywhere: the Phase 0 BullMQ spike and a manual boot of the API against a live Redis (without one every rate-limited route returns 500). **Lint debt unchanged:** client 28 warnings, backend 5 `no-non-null-assertion`. | Run `npm run spike:bullmq -w amin-backend` on Ubuntu and log it; boot `npm run start:dev` there against a real Redis and hit `/health` and `/admin/health`. Phase 5 adds `owners` and `postWithin`; Phase 6 sets `principalId` and binds CSRF to the session. Consider a `TRUST_PROXY` setting: `trustProxy: true` (existing) lets a client spoof `X-Forwarded-For` and dodge the IP rate limit if the API is reachable directly. CI confirmed green on `dev`. |
| 2026-11-29 | 5 | Domain schema and ledger v2. **Migrations:** `0003_domain.sql` (`owners` with one system owner, minimal `users`, `pockets` with a stable `code`, `lots`, `assets`, `asset_rules`, `fee_schedules`, `kyc_limits`, `feature_flags`, `quotes` shell, `operations`, hash-chained append-only `audit_log`, `outbox`; `accounts` gains `owner_id`, `pocket_id` -> pockets (composite FK so an account always has its pocket's owner), `lot_id`, `kind`, unique key `(pocket_id, asset_id, state, lot_id)` NULLS NOT DISTINCT; `ledger_transactions.reverses_id` UNIQUE so a transaction is reversed at most once; TRUNCATE blocked on ledger and audit tables; legacy text pocket ids are moved to system-owner pockets, checked against a scratch DB with rows) and `0004_roles.sql` (`amin_app`: `SELECT, INSERT` only on ledger and audit tables, `UPDATE (balance)` only on `accounts`, catalog insert-only). **Code:** `LedgerService.postWithin(tx, input)` (savepoint, so a domain failure leaves the caller's transaction usable), `post()` as a wrapper, `reverse`/`reverseWithin`, `statement` (keyset cursor, balance after each entry), `getOrCreateAccount`, `getOrCreateLot`; `platform/db` (`withTransaction`, `Db`: SERIALIZABLE option, retries `40001` and `40P01`); `AuditService.record/verifyChain` (advisory-lock-serialized chain, redaction with the log's key list); `OutboxService.enqueue` + `relayOnce` (`FOR UPDATE SKIP LOCKED`, job id `outbox-<id>`) and `OutboxRelay` (public app, `OUTBOX_RELAY`/`OUTBOX_POLL_MS`, off under Jest); `DomainModule`; `npm run seed:reference` (16 assets, rules, 15 fee rows, 3 KYC limits, 14 system pockets / 71 accounts, all `placeholder = true`, no users, idempotent, also run twice in CI); `npm run grant:app-role`; scripts use `DATABASE_URL_MIGRATE` when set. **Phase 4 follow-ups:** `http_idempotency.scope` is now `owner:<id>` / `staff:<id>` / `anon` (`request.ownerId`/`request.staffId`, to be set by the Phase 6/7 guards; the column stays text because staff are not owners); the CSRF token is still bound to its own cookie, **binding it to the session is left to Phase 6**. New error codes `LEDGER_TX_NOT_FOUND`, `LEDGER_ALREADY_REVERSED`, `LEDGER_NOT_REVERSIBLE` (contracts regenerated; no new routes). 115 backend tests pass (72 before), including: postWithin rolls back with the caller, lots coexist per unlock date, duplicate and ownerless accounts refused, reversal once / concurrent reversal, statement paging, audit chain verifies and detects edit/delete/forged hash, concurrent audit writers, outbox exactly-once under concurrent relays and a crash between queueing and commit, serialization retry on real write skew. **Choices to note:** (1) the demo's conversion fee (0.3%) and asset fee (0.5%) disagree; seeded as a `convert` default of 30 bp plus per-asset `trade` rows, flagged placeholder; (2) `kyc_limits.per_tx_minor` is empty (the demo had only daily limits); (3) ETH keeps the demo's 6 decimals (real chain: 18; confirm before real custody); (4) the audit chain cannot show rows cut off the end: publish `head` externally in Phase 30; (5) class-typed constructor parameters need an explicit `@Inject(Class)` because `tsx` scripts (`npm run contracts`) have no decorator metadata. **Not run on this server:** the `amin_app` role checks (the `amin` login has no CREATEROLE and the role does not exist here; those tests skip with a warning locally and fail when `CI` is set, so CI is where they ran) and `test/redis.int.spec.ts` (needs Redis; one case added for the outbox job ids). Lint debt unchanged except backend non-null warnings 5 -> 3. | On the Ubuntu machine: run the BullMQ spike and `test/redis.int.spec.ts`; boot the API against Redis and let the relay publish a row; on every real environment create `amin_app`, run `npm run grant:app-role` and set its login password. Phase 6 sets `ownerId`, binds CSRF to the session and adds the audit calls on auth. CI confirmed green on `dev`. |
| 2026-11-29 | 6 | Customer identity: OTP and sessions (new `backend/src/identity`, replaces the `auth` stubs). **Endpoints:** `POST /auth/otp/request` (phone normalised to `+98…`, Persian digits accepted; 60 s resend cooldown, 5 codes per number and 20 per IP per hour; 6-digit code stored only as an HMAC, 2 min TTL; the same answer for known and unknown numbers because it never looks the user up), `POST /auth/otp/verify` (5 wrong guesses lock the number for 15 min, attempts counted before the comparison, constant-time compare, single-use code; creates the user, its owner row and the `user.created` audit entry on first sign-in; starts the session, sets `__Host-kif_sid`, ends the session id the browser sent, returns `{user, csrfToken}`), `POST /auth/logout`, `GET /me`, `GET /me/sessions`, `DELETE /me/sessions/{id}`, `POST /auth/legacy-link` (501). **Platform:** `KvStore` port (`platform/kv`: `RedisKv` with a Lua `incr` that always sets the TTL, `MemoryKv` on the injected `Clock` when `REDIS` is null, so sessions and OTP state are testable without Redis); `SmsSender` port with `FakeSmsSender` and `KavenegarSmsSender` (POST body, no key/number/code in errors; `SMS_PROVIDER=fake` refused in production); `SessionService` (store keyed by SHA-256 of the cookie, idle 7 d, absolute 30 d, 10 per user, TTL-only renewal so a revoke cannot be undone by a racing request); `SessionGuard` is a global **deny-by-default** guard on the public app (`@Public(reason)` opts out; the e2e spec pins the exact public routes); `@CurrentUser()`, `assertOwnedBy`/`ownedOrNotFound` (404, not 403); the guard sets `request.ownerId` so `http_idempotency.scope` is `owner:<id>`. **CSRF is bound to the session id** (HMAC of the CSRF cookie and the session cookie; verify returns the new token). OpenAPI marks protected routes with a `sessionCookie` security scheme and a 401. New codes `ACCOUNT_SUSPENDED`, `SMS_UNAVAILABLE`; contracts regenerated. No new migration or table (so no new `amin_app` grant; `users` and `owners` were already granted). **Tests:** 184 pass here (115 before; 11 skipped = Redis and `amin_app` role specs): happy path, wrong code, lockout (also blocks the right code and new requests until it ends), expired code, single use, parallel verify (one winner), resend cooldown, hourly and per-IP limits, SMS outage, suspended account, logout invalidation, rotation, idle and absolute expiry, session cap, listing and revoking only your own sessions, cookie flags in development and production, CSRF token bound to the session (pre-login token and another session's token refused), idempotency scope `owner:<id>`, public-route allowlist, phone normalisation, Kavenegar adapter with a mocked `fetch`. **Choices to note:** (1) deny-by-default guard instead of per-route opt-in; (2) `otp/verify` is `@NoIdempotency` (single-use code; a replayed body could not carry the cookie); (3) the guard does not re-read `users.status` per request: an admin suspend action must call `SessionService.revokeAll` (sign-in already refuses non-active users); (4) no main pocket is created at sign-up (wallet phase); (5) found and fixed: a thrown Nest `NotImplementedException` became a 500, stubs now throw `DomainError("NOT_IMPLEMENTED")`. **Not run on this server:** the Redis half of `kv.spec.ts` (`RedisKv` against a real Redis, including the Lua scripts), `test/redis.int.spec.ts`, the real Kavenegar call (no credentials), and a manual sign-in against a booted API. | Ubuntu: run `npm test` with `REDIS_URL_TEST` set, boot the API against Redis with `SMS_PROVIDER=fake` and sign in by hand (the code is logged in development), check the `Set-Cookie` flags and that `redis-cli` shows no phone numbers or raw session ids. Before launch: Kavenegar account and a Verify template with `%token`, then set `SMS_PROVIDER=kavenegar`. Phase 12 front-end: use the `csrfToken` from verify, refetch `/csrf` after logout, treat `GET /me` 401 as signed out. Consider a `TRUST_PROXY` setting (the IP limits trust `X-Forwarded-For`). |
| 2026-11-30 | 7 | Staff identity, RBAC, admin audit (new `backend/src/staff`, `platform/crypto`, `admin/ip-allowlist.ts`; admin app only). **Migration `0005_staff.sql`:** `staff_roles`, `staff_role_permissions` (the §6.3 matrix as seed rows; `amin_app` is read-only on them), `staff_users`, `staff_recovery_codes`, `staff_sessions` (audit of sign-ins); grants for `amin_app` sit in the same file in a marked block, and `npm run grant:app-role` now re-applies `0004` plus every marked block of later migrations (so no applied file is edited). **Sign-in:** `POST /admin/auth/login` (Argon2id via `@node-rs/argon2`, an unknown login still costs one verification, same answer for wrong password, unknown login and disabled account) starts a 5 min *partial* session; `/admin/auth/totp` (authenticator code or recovery code) and `/admin/auth/enroll` + `enroll/confirm` (secret shown once, ten recovery codes shown once) **replace the cookie value** and return the new CSRF token; `/admin/auth/reauth` opens a 5 min window; `/admin/auth/logout`. **Guards:** `StaffSessionGuard` is global and deny-by-default (`@Public` / `@PartialSession` / `@RequirePermission` / `@AnyStaff`; a route with none is refused and a test pins that every route has exactly one rule and the exact public list); roles and permissions are read from the database on every request, so a role change or disabled account bites at once; idle 15 min, absolute 8 h, 5 sessions per member; `@RequireReauth()` on role change, password/authenticator reset and new recovery codes; `request.staffId` gives idempotency scope `staff:<id>`. **TOTP:** RFC 6238 through `@otplib/totp` with our own Node-crypto and base32 plugins (the umbrella `otplib` package pulls ESM-only plugins that Jest cannot load, so the plan's `otplib` is used as `@otplib/core` + `@otplib/totp`), ±1 step, secret sealed AES-256-GCM (`ENCRYPTION_KEY`, staff id as AAD), replay guard = atomic advance of `totp_last_step` (a code works once, including the enrolment code), recovery codes are keyed HMACs consumed by an atomic `UPDATE ... WHERE used_at IS NULL`. Lockouts: 5 wrong passwords per login name (unknown names lock too), 5 wrong second-factor codes per member, 30 password attempts per IP per 10 min. **Staff admin** (`staff.manage`): list/get, create (one-time password, `PASSWORD_CHANGE_REQUIRED` until replaced), rename/disable (revokes sessions), role change (super_admin only, never your own, never the last active super_admin, re-auth, audited before/after), reset password, reset authenticator, `GET /admin/roles`, `/admin/me` (+ password, recovery codes). Password policy: 12-128 characters, local breach list + simple variants, no repeated pattern, not built from login or name. Routes that carry a password are `@NoIdempotency` so nothing password-derived lands in `http_idempotency`. **Audit:** the guard writes `admin.denied` for every refusal once the member is known; `AdminAuditInterceptor` writes `admin.request` (actor = staff, route pattern, outcome; never body or query) for every request that reaches a handler; mutations write their own before/after row in the same transaction; failed sign-ins write `staff.login_failed`. **`ADMIN_ALLOWED_CIDRS`** (IPv4/IPv6, malformed value fails the boot) is the first `onRequest` hook of the admin listener. **Bootstrap:** `npm run staff:create-superadmin` (interactive, password not echoed, audited); `--password-from-env` exists for the verify script, is refused in production, and there is no default account. New env: `ENCRYPTION_KEY` (required; `.env.example`, CI, `loadEnv`), `ADMIN_ALLOWED_CIDRS`. New codes: `INVALID_CREDENTIALS`, `TOTP_REQUIRED`, `TOTP_INVALID`, `TOTP_ALREADY_ENROLLED`, `STAFF_LOCKED`, `PASSWORD_POLICY`, `PASSWORD_CHANGE_REQUIRED`, `REAUTH_REQUIRED`, `IP_NOT_ALLOWED`, `CONFLICT`; contracts regenerated (admin document now has the staff routes and the `sessionCookie` scheme). 254 backend tests pass here (184 before; 11 skipped = Redis and `amin_app` role specs), including the §7 done-when: login without TOTP -> 401, permission denied -> 403 and audited, idle and absolute session timeout, single-use recovery codes, TOTP replay refused; plus lockouts, rotation, re-auth window, role-change rules, disabling, CIDR filter, cookie flags in dev and production, and "no password, secret or recovery code in `audit_log` or `http_idempotency`". **Choices to note:** (1) permissions are read live per request instead of cached in the session; (2) the audit interceptor sits inside validation and idempotency, so validation failures and idempotent replays are not audited again (documented in `backend/CLAUDE.md`); (3) recovery codes use an HMAC (not Argon2) because they are 50 random bits and must be looked up; (4) `migration.manage` and `orgs.verify` are unassigned until Phases 26/28; (5) `staff_sessions` records no end for a plain timeout. **Not run on this server:** the live HTTP flow against a booted API with Redis (added to `scripts/ubuntu-verify.sh`, section 10b: bootstrap CLI, partial-session 401, enrolment, replay, recovery code, RBAC 403 + audit rows, re-auth, role change, no secrets in DB/Redis/logs, cookie flags, `ADMIN_ALLOWED_CIDRS`), the Redis-backed `RedisKv` path for staff sessions, and the `amin_app` privilege checks on the staff tables (also in the script, section 6). **Test hand-off:** see the reply that ended this session; the script needs ~70 s more than before (it waits for TOTP time steps). | Phase 8 builds the admin app on these endpoints (login, totp, enroll, reauth, me, staff); the front-end refetches `GET /admin/csrf` after any 401 or logout and uses the `csrfToken` from login/totp/enroll-confirm. Publish the audit-chain head externally in Phase 30. Replace the local breach list with the full HIBP list when ops wants it. Consider a `TRUST_PROXY` setting before relying on `ADMIN_ALLOWED_CIDRS` (it trusts `X-Forwarded-For`). When Phase 14 lands, turn `PUT /admin/staff/{id}/role` into a pending approval. |
| 2026-11-30 | 8 | Admin app scaffold (new `admin/` workspace `amin-admin`, port 3200, plus additions to `packages/fa-kit`). **App:** Next 16.4.6 / React 19.3 / Tailwind v4 / Estedad; `<html lang="fa" dir="rtl">`; `src/proxy.ts` per-request nonce CSP (`frame-ancestors 'none'`, `connect-src` = the admin API origin only, no third-party hosts), static headers in `next.config.ts` (HSTS, nosniff, `Referrer-Policy: no-referrer`, Permissions-Policy, COOP, `X-Frame-Options`, `X-Robots-Tag: noindex`, `Cache-Control: no-store` except hashed assets); `src/lib/env.ts` validates `NEXT_PUBLIC_ADMIN_API_URL` and `NEXT_PUBLIC_ENVIRONMENT` at build time (no fallbacks). **API client** (`lib/api/client.ts`, only module that touches the network; pages may not import it): `openapi-fetch` over the generated admin types, `credentials: "include"`, `X-CSRF-Token` from `GET /admin/csrf` (memory only; replaced by the `csrfToken` that login/totp/enroll-confirm return, dropped after a 401), 15 s timeout, no POST retries, problem+json -> `ApiError {code, params, requestId, status}` (`NETWORK`/`TIMEOUT`/`UNKNOWN` from the browser), and a registered handler for 401 `UNAUTHENTICATED`/`TOTP_REQUIRED` (clears the cache, goes to `/login?ended=1` or `/login/totp`; wrong password/code stay form errors). TanStack Query provider (retry only on network failure, refetch on focus, no polling because every request renews the 15 min idle timer). `@amin/contracts` got `main/types/exports` so `import type { AdminPaths } from "@amin/contracts"` works. **Screens:** `/login` -> `/login/totp` (or a recovery code) -> `/enroll` (secret requested by a button, QR drawn locally as SVG from the `otpauth://` URI with `qrcode`, ten recovery codes shown once with "I saved them" gate, copy/download), پیشخوان (placeholder cards), حساب من (profile, current session, change password, new recovery codes behind re-auth), کارکنان و نقش‌ها (list, create with a browser-generated one-time password, change role behind re-auth, disable/enable, no actions on your own row). Nav is filtered by `GET /admin/me` permissions (`lib/nav.ts`; courtesy only); a member with a one-time password is held on `/me`. `useWithReauth()` handles `REAUTH_REQUIRED` (dialog, fresh code, repeat once with the same idempotency key). Environment banner (محیط توسعه / آزمایشی amber / عملیاتی red). **UI kit** (`components/ui`): Button/ButtonLink, Field family, Dialog (native `<dialog>`), Tabs (ARIA, RTL-mirrored arrows), DataTable (loading/error/empty/ready, sticky header, `aria-sort`), StatusPill (glyph + colour), MaskedValue (reveal asks for a reason and calls an audited handler), ErrorState (+request-id copy), Toast, Money, JalaliDate, Ltr, QrCode, Card/KeyValue/Banner/PageHeader. Copy: `copy/fa.ts` and `copy/problem-messages.ts` (formal Persian; a test lists the codes the screens can meet). ESLint boundaries: no raw controls or `lib/api/client` in `src/app/**`, no `features/`/API in `components/ui`, no hex colours, no browser storage, no `Math.random`. **fa-kit:** `formatAmount` (bigint-exact, decimals from the asset, never a float), `toJalali`/`formatJalali` (Tehran time), `maskPhone/Iban/NationalId/Login`, `isolateLtr/stripBidi`, `toLatinDigits`, `theme.css` (tokens; the client keeps its own copy until Phase 29), 18 unit tests. **Tests here:** admin 98 vitest tests (API client incl. CSRF/problem/timeout/no-retry/session-lost, copy, UI kit, auth flows, shell + RBAC nav + logout, staff page incl. re-auth with the same key, my account), axe-core on login, TOTP, enrolment QR step, shell, tables, tabs, my account; 18 Playwright tests (Chromium + Firefox, API faked with `page.route`): sign-in, enrolment, nav by permission, creating a user, RTL layout facts, axe **with colour contrast** on login, dashboard, staff, account. I looked at Chromium and Firefox screenshots: RTL is correct (sidebar on the right, start-aligned tables, dialog close on the end side). **Found by a test and fixed:** after "خروج" the mounted shell refetched `GET /admin/me`, got 401 and redirected to `/login?ended=1`, showing "session ended" after a deliberate sign-out; the shell now stops querying once it is leaving. **Added for Ubuntu:** `scripts/ubuntu-verify.sh` section 7b (Playwright browsers, `npm run test:e2e -w amin-admin`) and 10c (admin app `next start` against the live admin API: headers, per-request nonce, CSP, no `X-Powered-By`, CORS preflight for the admin origin and not for a foreign one, then `admin/e2e-live/live.spec.ts` in a real browser: bootstrap super admin enrols with a TOTP code it computes itself, creates a support user, signs out/in, the support user changes the one-time password and sees a limited nav, and `GET /admin/staff` returns 403 from the page); CI got an `admin-e2e` job and the admin `NEXT_PUBLIC_*` vars; CODEOWNERS covers `admin/next.config.ts`, `src/proxy.ts`, `src/lib/api`, `src/features/auth`. **Choices to note:** (1) DataTable is client-side; TanStack Table and URL-synced server pagination arrive with the first big list (Phase 13), and react-hook-form was not needed for these few forms; (2) the `x-csrf-token` header is required by the generated types, so call sites spread `CSRF_PLACEHOLDER` and the middleware sets the real value; (3) reset-password and reset-authenticator for other members exist in the API but have no screen yet; (4) the session list of حساب من shows only the current session because the API has no listing endpoint; (5) Next rewrites `admin/tsconfig.json` with `allowJs: true` on every build and it is left in; (6) no backend change and no new backend env var. **Not run on this server:** the live HTTP flow (API + Redis + the browser against it) and CORS preflight against the real listener (10c), `bash -n` of the script (no bash here), and the Chromium run against a Linux Chrome. | Ubuntu: `git pull && bash scripts/ubuntu-verify.sh --docker --no-install` (about 5 min longer: browsers, 10c waits for TOTP steps). Phase 13 builds users, transactions and server pagination on this scaffold and wires `MaskedValue.onReveal` to an audited endpoint. Add reset-password/reset-authenticator screens when a need appears. Revisit the idle-timeout warning (a banner before the 15 min cutoff) if staff complain; it must not poll. |
| 2026-12-01 | 9 | Passkeys and step-up (backend `src/identity/passkey*.ts`, `step-up*.ts`; client `features/auth`). **Backend:** migration `0006_passkeys.sql` (`passkeys`: public key, counter, transports, soft revoke; `amin_app` may update only `counter, backed_up, last_used_at, revoked_at, name`). `@simplewebauthn/server` 14.1.0: server-made challenges kept 5 min in the KV store and burned on first read (bound to kind and to user/session), attestation `none`, resident + user-verified keys, origin and `rpId` from env (`WEBAUTHN_RP_ID`, `WEBAUTHN_ORIGIN`, `WEBAUTHN_RP_NAME`; `loadEnv` checks the id against the origin, https unless localhost), counter must move forward, `userHandle` must match the credential's owner, 10 passkeys per customer, one `PASSKEY_INVALID` for every refusal. Routes: `POST /auth/passkey/login/{options,verify}` (public; same session, rotation and CSRF token as OTP sign-in), `GET /me/passkeys`, `POST /me/passkeys/options`, `POST /me/passkeys`, `DELETE /me/passkeys/{id}`. **Step-up framework:** `@RequireStepUp(purpose)` enforced in `SessionGuard` (so before validation and before an idempotent replay) -> `401 STEP_UP_REQUIRED {purpose, methods}`; grants live 5 min per (session, purpose) in the KV store; `POST /auth/step-up/otp/request`, `/auth/step-up/otp`, `/auth/step-up/passkey/options`, `/auth/step-up/passkey` (the code goes only to the account's own number; 5 passkey failures per session lock it for 15 min). New codes `PASSKEY_INVALID`, `PASSKEY_LIMIT`; audit `passkey.registered`, `passkey.revoked`, `auth.login_passkey`, `auth.step_up`; the OpenAPI document marks guarded routes with `x-step-up`; contracts regenerated. **Client:** `features/auth/passkey.ts` rewritten on `@simplewebauthn/browser` 14.0.0 behind a `PasskeyApi` port (no network, nothing stored in the browser), `StepUpDialog` (passkey first when the account has one, else SMS code; one attempt at a time), `auth-problems.ts`. **Removed:** the demo passkey (`passkeyId` in the store, seed version 11 -> 12, the settings row, the login button) and the fake 2FA switch (A9); settings has no security section until Phase 12 mounts the real one. **Found and fixed on the way:** (1) the CORS `methods` default is GET, HEAD, POST, so every browser `DELETE` (`/me/sessions/{id}`) and `PUT` (`/admin/staff/{id}/role`) would have failed its preflight: set explicitly, with a test; (2) five constructors (`ValidationInterceptor`, `CsrfGuard`, both CSRF controllers, `IdempotencyInterceptor`, `IdempotencyService`) lacked `@Inject`, which works in Jest but gives `undefined` under `tsx`: fixed (found by booting the app under `tsx`). **Tests here:** backend 290 pass, 11 skipped (Redis and `amin_app` role specs); 32 new passkey/step-up e2e tests against Postgres with a software authenticator (`test/authenticator.ts`: real ES256 signatures and CBOR, so the real library verifies): step-up required, purpose scoping, 5 min expiry, other-device not covered, OTP lockout, registration (replay by idempotency key, burned and expired challenges, wrong origin, no user verification, swapped challenge, someone else's challenge, malformed body, limit), sign-in (replay, forged signature, unknown credential, wrong origin, counter that does not advance, suspended account, session rotation), passkey step-up (another customer's passkey, another session's challenge, lockout), revoke (step-up, IDOR as 404, revoked passkey stops working); client 82 pass (13 new: ceremonies, error kinds, dialog flows); admin 98, fa-kit 18 unchanged. **Done-when browser check:** `client/e2e-live/passkeys.spec.ts` runs the real `passkey.ts` in Chromium with a CDP virtual authenticator against a running API (step-up refused, OTP step-up, registration, passkey-only sign-in with the counter moving, passkey step-up, removal, revoked passkey refused); it passed here against `npm run live-server -w amin-backend` (the public app on a real socket with in-memory KV and the test database, no Redis) and is in `scripts/ubuntu-verify.sh` section 10d against the real build with Redis, plus privilege checks on `passkeys` (section 6), a CORS DELETE/PUT check, audit/Redis-TTL/no-payload checks. **Choices to note:** (1) `GET /me/passkeys` is not behind a step-up (the plan says all; it lists names and dates only and settings needs it to show state); (2) a step-up OTP shares `OtpService` with sign-in, so one asked within 60 s of the sign-in code answers 429: the client must show `retryAfterSeconds`, and a later change could let an OTP sign-in open the `passkey` window; (3) the step-up window is not one-shot (plan: window); (4) the settings passkey list and the login-page passkey button are not mounted: they need the API client of Phase 12 (the building blocks and the live check exist). **Not run on this server:** `scripts/ubuntu-verify.sh` (no bash; its new sections were only read through), the Redis-backed `RedisKv` path for challenges and step-up keys, the live check against the real server build, Firefox/WebKit (virtual authenticator is Chromium only). | Ubuntu: `git pull && bash scripts/ubuntu-verify.sh --docker --no-install` (about 70 s longer). Phase 12: implement `PasskeyApi` and `StepUpApi` over the generated client, mount the passkeys list in settings and the passkey button on the login page, and open `StepUpDialog` on every `STEP_UP_REQUIRED`. Phase 10 (bank accounts) and Phase 17 (withdrawals) add `@RequireStepUp("bank_account")` / `("withdraw")` to their routes. Consider an `onPasskeyRegistered` nudge after first sign-in. |
| 2026-12-01 | 10 | KYC and bank accounts (new `backend/src/kyc`, `backend/src/banking`; public app only). **Migration `0007_kyc_banking.sql`:** `users.kyc_level` becomes 0..3 and **new accounts start at 0** (identity not verified; `GET /me/limits` is all zero; the OpenAPI `kycLevel` is now 0..3, so the client's own `KycLevel` type is untouched until Phase 12), plus `first_name`, `last_name`, `national_id_enc` (AES-256-GCM, AAD `user:<id>:national_id`), `national_id_hash` (keyed HMAC, unique: one account per national ID), `identity_verified_at`; `kyc_cases` (level, provider, provider_ref, redirect_url, status pending/approved/rejected/expired, sealed result, one pending case per user and level); `bank_accounts` (IBAN, bank code and name, owner name from the inquiry, `match_status` can only be `matched`, soft delete). `amin_app` grants are in the marked block (cases: update only provider_ref/redirect_url/status/reason/result/timestamps; bank accounts: only `deleted_at`). **Endpoints:** `GET /kyc`, `POST /kyc/identity` (level 1: checksum, then Shahkar `matchMobile` for the signed-in mobile, then the registry name for national ID + Jalali birth date; 5 tries per hour; refused attempts are stored as rejected cases and audited without the ID), `POST /kyc/{2|3}/start` (needs the level below, one open case, provider call outside the DB transaction, a provider failure expires the row and answers 503), `POST /webhooks/kyc` (`@Public`, shared secret `KYC_WEBHOOK_SECRET` in `X-Webhook-Secret`, 404 when unset; the body is only `{providerRef}` and the decision is **re-read from the provider**, so a forged or replayed call cannot decide anything), `KycPoller` (every `KYC_POLL_MS`; also expires cases the provider never accepted or decided), `GET /me/limits` (latest effective `kyc_limits` row for the level, money as strings), `GET/POST /bank-accounts` (IBAN shape, ISO 7064 mod-97 and bank-code table, then `BankInquiry`; kept only when the owner equals the registry name after Persian normalisation: ی/ي/ى, ک/ك, ZWNJ, spaces, diacritics, first/last either order, nothing fuzzier; max 5 per customer, 10 inquiries per hour, IBAN returned masked) and `DELETE /bank-accounts/{id}` (`@RequireStepUp("bank_account")`, soft delete, someone else's id is 404). Ports `IdentityInquiry`, `KycProvider`, `BankInquiry` with fakes (HTTP-drivable rules in `kyc/fakes.ts`, test hooks for everything else) and "unavailable" adapters. New env: `KYC_PROVIDER` (`fake` default, refused in production, or `none` = every inquiry answers 503), `KYC_WEBHOOK_SECRET`, `KYC_POLL_MS` (in `.env.example`). New codes: `NATIONAL_ID_INVALID`, `KYC_IDENTITY_MISMATCH`, `KYC_IDENTITY_IN_USE`, `KYC_ALREADY_VERIFIED`, `KYC_PREREQUISITE`, `KYC_CASE_OPEN`, `KYC_PROVIDER_UNAVAILABLE`, `IBAN_INVALID`, `IBAN_NOT_FOUND`, `BANK_OWNER_MISMATCH`, `BANK_ACCOUNT_EXISTS`, `BANK_ACCOUNT_LIMIT`; contracts regenerated and drift check passes. **Tests here:** backend 341 pass (329 before, 11 skipped = Redis and `amin_app` role specs), of which `test/kyc.e2e.spec.ts` is 37 against Postgres: the done-when (match and mismatch for identity and for bank owner, invalid IBAN, an IBAN owned by someone else, a level upgrade through the webhook), plus Shahkar-before-uniqueness, one account per ID, rate limits, replay by idempotency key, provider down, poller, expiry, webhook secret rules, versioned limits, step-up on removal, IDOR as 404, no ID or stranger name in the audit log; client 82, admin 98, fa-kit 18 unchanged. **Choices to note:** (1) **no real Finnotech/Jibit adapter**: the plan says to choose one from the available contract and there is none, and an adapter written against remembered endpoints could not be tested; production must run `KYC_PROVIDER=none` (every inquiry 503) until one exists, so this is the one thing missing from "Done when"'s spirit; (2) level 0 is new (the plan called the OTP + ID + Shahkar state level 1); (3) the name used for the bank match comes from the registry (needs the birth date, a small addition to the plan's "national ID + Shahkar"), never from the customer; (4) `POST /bank-accounts` has no step-up (the plan asks for it on DELETE only; the owner match is the guard); (5) `banks.ts` lists the long-standing bank codes and must be checked against the central bank's list. **Not run on this server:** `scripts/ubuntu-verify.sh` (no bash), the Redis-backed KV path for the KYC/bank rate-limit keys, the poller on a real timer, and the `amin_app` privilege checks (all added to the script: section 6 and new section 10e). | Ubuntu: `git pull && bash scripts/ubuntu-verify.sh --docker --no-install` (about 10 s longer). Contract needed to build the real adapter: Shahkar, civil-registry name lookup, IBAN owner inquiry, hosted eKYC for levels 2/3 and its webhook format. Phase 11 reads `kyc_level` and `GET /me/limits` data for the policy engine; Phase 12 builds the verify and bank screens on these endpoints (levels 2/3 open `redirectUrl`) and removes the demo `setKyc`/`verifyBank`/`addBank`; Phase 17 adds `@RequireStepUp("withdraw")`. |
| 2026-12-01 | 11 | Policy engine, wallet and pockets API (new `backend/src/policy`, `catalog`, `wallet`; public app only). **Policy:** `policy.engine.ts` is one pure `evaluate(context, intent) -> {ok} | {ok:false, code, params}` that ports every branch of the client's `check()` (migration read-only, product outage, frozen holding, pocket lock on the server clock, KYC, bank, daily withdraw/transaction limits, transferable/settling, convert, funds) in the same order, plus the branches the demo skipped: conversion limits by rial value, `schedule_run`, `split` (claimable only), `gift_redeem`, an unknown asset (never read as rial), a non-withdrawable asset, a per-transaction cap, suspended accounts, and the pocket actions `lock_pocket`/`edit_pocket`. `PolicyService.loadContext` loads the inputs server-side (user level and status, the `kyc_limits` row in force, live bank accounts, pockets, `feature_flags` `<product>.down`, the catalog, and **daily usage as a SUM over `operations` in the Tehran day**, so nothing resets), sequentially so it is safe on a pinned transaction connection; `lockOwnerLimits` is the per-owner advisory lock operations must take first. Migration stage is fixed at `done` until Phase 28 and freezes are the ledger `blocked` state (Phase 19). `allowedActions` (`move, convert, withdraw, pay` per holding; `move, lock, edit` per pocket) come from the same engine, each with a `{code, params}` reason. **Endpoints:** `GET /assets`, `GET /wallet` (totals computed here: total, withdrawable excluding locked pockets, giving, and `complete:false` while any holding has no price, because only rial can be valued before the price feed), `GET /pockets`, `POST /pockets` (max 30 goals), `PATCH /pockets/{id}` (goal pockets only), `POST /pockets/{id}/lock` (new step-up purpose `pocket_lock`; irreversible: a later request can only extend, at most 10 years, goal pockets only, level 1+), `GET /transactions` (keyset cursor with microsecond time, filters asset/pocket/type/from/to, only the owner's own entries) and `GET /transactions/{ref}` (404 for anyone else's). Default pockets (`main, amian, qatreh, fgold, ffixed, finfl`) are created in the sign-in transaction and back-filled on every sign-in. **Migration `0008_wallet.sql`:** `ledger_transactions.ref` (`KF-` + 10 Crockford base-32 characters from a CSPRNG, unique, CHECK-constrained; `LedgerService` draws it and retries a collision; old rows keep NULL because the table is append-only) and `operations.amount_rial_minor`. Client: only the `pocket_lock` step-up purpose and its copy; contracts regenerated. **Tests:** 68 table-driven policy cases (one per code and branch, plus `allowedActions`), 27 Postgres e2e cases (IDOR on every read, idempotent replay and invalid body on every mutation, step-up before 404, locked-pocket `POCKET_LOCKED {until}` then allowed after the date, Tehran-day usage boundaries, paging, filters). `scripts/ubuntu-verify.sh` gets section 10f (live wallet, pockets, replay, PATCH preflight, the step-up lock over real Redis). | Prices for non-rial valuation (Phase 16/20). Quote-based operations must call `loadContext` + `require` inside their transaction after `lockOwnerLimits` (Phase 15+). Transaction list is per ledger posting; Phase 15+ may group hold/settle postings by operation. Phase 12 builds the client on these routes. |
| 2026-12-04 | 12 | Client API foundation (`client/`, small additions to `packages/fa-kit`; no backend source, API or migration change, no new env var). **API layer:** `lib/api` (`openapi-fetch` over the generated public types: cookies, in-memory CSRF token, caller-owned `Idempotency-Key`, 15 s timeout, problem+json -> `ApiError`, 401 `UNAUTHENTICATED` -> `/login`, no POST retry) and TanStack Query 5.108.4 (`useMe`, `useWallet`, `useAssets`, `usePockets`, `useTransactions`, `useTransaction`, KYC, limits, bank accounts, passkeys). **Sign-in:** real OTP and passkey sign-in, `LoginGate`/`AppShell` gate on `GET /me`, logout ends the server session and calls `queryClient.clear()`; the "حساب قبلی دارم" shortcut (A6) is gone until Phase 28. **Screens on the API:** home, assets, asset detail, pockets (create goal pocket; lock with step-up and an explicit "cannot be undone" confirm), pocket detail, activity (load more, tags, CSV of what is loaded), transaction by `KF-` ref, notifications (empty until P24), settings (identity, bank accounts add/remove, passkeys list/add/remove), verify (level 1 form, level 2/3 cases, server limits), profile and account menu. Phase 9/10 follow-ups done: `PasskeyApi`/`StepUpApi` implemented, `StepUpDialog` opens on `STEP_UP_REQUIRED` and the call is repeated once with the same key; demo `setKyc`/`verifyBank`/`addBank` removed. **Temporary store:** now `DemoStoreProvider`/`useDemoStore`, in memory only, mounted inside the signed-in shell, remaining methods tagged `@deprecated temp` with the phase that removes each; the 14 screens still on it show a "sample data, no money moves" banner (`features/shell/sample-data.ts`). **Nothing in web storage:** ESLint bans it; the old `kif-demo-state` key is deleted on load. **Money:** `AmountInput` takes and emits minor-unit strings (`parseAmountInput`, `formatAmountInput`, `minorToDecimalString`, `formatTomanHint` in fa-kit); the float `parseAmount`/`tomanHint` are deleted; sample screens convert in one deprecated file (`lib/demo-amount.ts`). **Tests here:** typecheck, lint (0 errors; client warnings 28 -> 23), build, `contracts:check`, `format:check` pass; tests: client 122 (83 before), admin 98, fa-kit 26, backend 436 pass and 11 skipped (Redis and `amin_app` specs). **Browser, run here** against `npm run live-server` (now seeds reference data; real API and Postgres, no Redis), Chromium: new `client/e2e-app/app.spec.ts` 7/7 on the built app (sign-in with the code from the log, empty wallet, `localStorage`/`sessionStorage`/`indexedDB` empty and only HttpOnly cookies, goal pocket, identity and bank account, lock with step-up, passkey added and used to sign in, no CSP violation) and `e2e-live` passkeys 4/4. Screenshots showed the masked phone number's digit groups reversed in RTL; fixed with an LTR isolate. **Choices to note:** (1) pocket deposit/withdraw tiles are disabled ("soon") until transfers exist, because the sample screens do not know server pocket ids; (2) the pocket lock moved from the create form to the pocket page (it needs step-up and level 1); (3) the dispute buttons are gone until Phase 24, the fake "connected products" section and the sample notifications are gone; (4) the claimable banner has no actions until Phase 21; (5) search, tags and CSV cover the loaded pages only (the API has no text search); (6) `quoteSeconds` stays a browser countdown on the gold sample until Phase 16 has quotes. **Not run on this server:** `scripts/ubuntu-verify.sh` (no bash, so its new section 10g was only read through), the browser checks against the Redis-backed server build, `npm audit` and jscpd (left to CI). | Ubuntu: `git pull && bash scripts/ubuntu-verify.sh --docker --no-install` (about 3 min longer: 10g). Each of Phases 15-28 removes its screens from `sample-data.ts` and its methods from `lib/store.tsx`; Phase 16 re-enables the pocket tiles and replaces the countdown with the quote's `expiresAt`. Production: the app and API must share a site (`SameSite=Strict` session cookie), e.g. `app.` and `api.` of one domain. |
| 2026-12-04 | 12 (hand-off) | Pushed `f32fa2d`; its CI `security` job (gitleaks) failed on what was the one new key-like literal, a made-up idempotency key in `client/src/lib/api/client.test.ts` (the job log was not readable from here). `78de356` replaces it with an obviously fake value and CI is green there (verify, admin-e2e, security, duplication). The old dummy value stays in the history of `f32fa2d`. **Waiting for Ubuntu:** `git pull && bash scripts/ubuntu-verify.sh --docker --no-install`; send back the PASS/WARN/FAIL summary and the log of each failure (10g logs to `.verify-logs/customer_app_in_a_real_browser__*.log`). | Phase 12 is complete once that run is clean or its failures are accepted. |
| 2026-12-04 | 11 (Ubuntu results) | The Ubuntu run (Phases 0-12) reported PASS 252, WARN 1 (the production-only `Secure`/`__Host-` cookie note), FAIL 2, both in section 10f and both mistakes in `scripts/ubuntu-verify.sh`, not in the API: (1) "six default pockets" counted the string `"kind":"system"`, which also appears in the `pocket_kind` params of refused `allowedActions` (18 for a verified customer); (2) the idempotent replay was compared byte for byte, but a stored response comes back from `jsonb` with its keys reordered. Fixed: pockets are counted as objects, the replay is compared as JSON (`json_same`), and a new check asserts the replay created one pocket only. **Run here:** `sh -n` on the script, and section 10f's text unchanged against `live-server` (Postgres, no Redis) with Git's bash: all its checks pass; the two old assertions reproduce the failures (18 instead of 6, bytes differ). No application code changed. | Ubuntu: `git pull && bash scripts/ubuntu-verify.sh --docker --no-install`; expect FAIL 0. |
| 2026-12-05 | 12 (Ubuntu results) | The next Ubuntu run reported PASS 252, WARN 1 (the same cookie note), FAIL 3, all in section 10e and all from one mistake in `scripts/ubuntu-verify.sh` (there since Phase 10): the "bad check digit" ID was made by forcing the last digit to 0, which is the valid ID whenever the check digit already is 0 (that run's `1455935980`; about 1 run in 11). The API rightly verified it, so the next two identity calls answered `409 KYC_ALREADY_VERIFIED`. Fixed: the bad ID uses the check digit plus one. Nothing was reported from 10f or from 10g (the Phase 12 browser check). **Run here:** `sh -n`, and 10e's identity and bank-account part (the script's own text, up to the level-2 case) against `live-server` with `C:\src\git\usr\bin\sh.exe`: the old script with that run's ID reproduces the three failures; the fixed one passes 19/19 both with a check digit of 0 and with another. No application code changed. | Ubuntu: `git pull && bash scripts/ubuntu-verify.sh --docker --no-install`; expect FAIL 0. |
| 2026-12-05 | 12 (complete) | The Ubuntu run is clean: PASS 255, WARN 1, FAIL 0. The warning is the standing one: `Secure` and `__Host-` cookies can only be checked in production over HTTPS. Phase 12 is complete. | Next: Phase 13 (admin: support and users). |
| 2026-12-05 | 13 | Admin: support and users (new `backend/src/support`, admin app only; screens in `admin/`). **Migration `0009_support.sql`:** `disputes` and append-only `dispute_events` (`amin_app` may update only `status, assignee_id, updated_at, closed_at`), two indexes for the staff lookups, and two new permissions: `disputes.read` (support, auditor) and `users.sessions.revoke` (support, compliance). **API:** `GET /admin/users?q=` (mobile, national ID by its keyed hash, user id, transaction reference; no name search), `GET /admin/users/{id}` (every section of section 6.4; transactions, cases and audit activity are null without `tx.read`, `disputes.read`, `audit.read`), `GET .../transactions`, `POST .../reveal {field, reason}` (audit row committed before the value is returned; never stored for replay), `GET` and `DELETE .../sessions[/{sessionId}]` (forced logout with a reason, reaching the customer through the shared Redis), `GET /admin/transactions/{ref}` (both sides, operation, reversal; read-only, redacted), disputes queue, detail, open, status workflow, assignment and notes. Personal data leaves the server masked. `admin.request` audit rows now carry the path parameters, so a read names whose record it was. **Admin UI:** users list and search, the nine User 360 tabs, transaction lookup, top-bar search (a customer search term stays in memory, never in the address), case queue and case page, `ReasonDialog`, `Pager`. No new env var, no new dependency. **Decisions to confirm:** (1) support keeps no `users.pii.reveal`, as in the section 6.3 matrix, so in the 'done when' the reveal is done by `compliance`; support and the auditor are refused with 403; (2) TanStack Table (section 6.2) was not added: cursor and filters are URL parameters over the existing `DataTable`; (3) customer-visible dispute messages are stored only until Phase 24 (the screen says so); (4) a reveal needs no re-auth and has no per-member rate limit. **Verified on the Windows server:** format check, typecheck, lint, build and `contracts:check` pass; `npm test` backend 472 passed / 11 skipped (Redis), admin 121, client 122, fa-kit 26; admin Playwright 24/24 (Chromium + Firefox); `ubuntu-verify.sh` section 10h run against `live-server` with native Postgres: 65 PASS, 0 FAIL, including `e2e-live/support.spec.ts`; `e2e-live/live.spec.ts` passes. Not runnable here: Redis, Docker, the `amin_app` role checks (the role does not exist on this machine). | Ubuntu run pending. A reverse proxy in front of the admin listener must not log query strings (Phase 30). Phase 24 delivers dispute messages; Phase 19 adds freezes and the audit viewer. |
| 2026-12-05 | 13 (hand-off) | Pushed `dd53bb4`; CI is green on it (verify, admin-e2e, security, duplication). To test on Ubuntu: `git pull && bash scripts/ubuntu-verify.sh --docker --no-install`; new checks are in section 6 (grants on `disputes` / `dispute_events` as `amin_app`) and section 10h (staff support checks and a browser run of the panel, about 2 min). Send back the PASS/WARN/FAIL summary and, for each failure, the log it names. | Phase 13 is complete only after a clean Ubuntu run. |
| 2026-12-05 | 13 (complete) | The Ubuntu run is clean: PASS 313, WARN 1, FAIL 0, which includes the new grant checks of section 6 and the whole of section 10h. The warning is the standing one: `Secure` and `__Host-` cookies can only be checked in production over HTTPS. Phase 13 is complete. | Next: Phase 14 (maker-checker framework and adjustments). |
| 2026-12-05 | 15 | **Top-up via Zarinpal, done before Phase 14** (decision; answers Q1). Zarinpal's v4 docs re-read, error list included; none of the planned defaults is contradicted (new from them: 1,000 rial minimum, 100,000,000 toman cap, `-14` callback-domain and `-10` terminal/IP errors; error bodies and HTTP statuses are mostly undocumented). Migration `0010_topups`; `PaymentGateway` port with the dev-only fake (page with ok / cancel / pending / fail) and the real adapter, chosen by `PSP_PROVIDER`; `POST /topups`, `GET /topups/{id}`, public `GET /psp/callback` (verifies the stored amount, never trusts the address); worker (due checks plus the unverified list); `needs_review` with audit for what needs staff. Client `/topup` and `/topup/return` on the API. Also: `charisma-docs` added to `.prettierignore` (CI had been red on `format:check` since the two charisma commits). Verified here: root typecheck, lint (0 errors), tests (backend 550 passed, 11 Redis ones skipped; client 142; admin 121; fa-kit 26), build, format check; verify section 10i against `live-server` (all checks passed); the customer-app browser run against `live-server` (8/8). Not runnable here: Redis and Docker checks, anything against Zarinpal. | Ubuntu run; then a Zarinpal sandbox payment and one small real payment by hand. Next: Phase 14. |
| 2026-12-05 | 15 (hand-off) | Pushed `101dcba`; its CI failed only in gitleaks, on a repeated placeholder key in the new spec (no secret). Fixed in `66b57ae`, on which CI is green (verify, admin-e2e, security, duplication). The full-history finding stays in `101dcba`. To test on Ubuntu: `git pull && bash scripts/ubuntu-verify.sh --docker --no-install`; new checks are the `topups` grants in section 6, section 10i (production settings, fake gateway, callback, worker; about 2 min) and a top-up in the browser run 10g. Then by hand: a Zarinpal sandbox payment and one small real payment (callback host must match the terminal's registered domain). Send back the PASS/WARN/FAIL summary, the log of each failure, and for the manual payments the top-up's status row and any `TopupService` log lines. Never send `.env`. | Phase 15 is complete only after a clean Ubuntu run. Next: Phase 14. |
| 2026-12-05 | 15 (Ubuntu run) | PASS 356, WARN 1 (the standing HTTPS-cookie one), FAIL 1: `repeat run 1/3`; the developer reports everything else tested OK. The failure was a flaky assertion from Phase 7, not Phase 15: `staff.e2e.spec.ts` required "1234" to be absent from audit rows, and it turned up by chance inside a random hash. Fixed that and the same flaw in `platform.units.spec.ts` ("0912" against a log line with a timestamp) by using letter markers. Verified here: root typecheck, lint, format check, tests (backend 550 passed, 11 Redis ones skipped) and build. | A clean re-run on Ubuntu (or acceptance of the explained failure) completes Phase 15. Next: Phase 14. |
| 2026-12-05 | 15 (complete) | The Ubuntu run is clean: PASS 360, WARN 1, FAIL 0, which includes the `topups` grant checks of section 6, section 10i, the top-up in the browser run 10g and all the repeat runs. The warning is the standing one: `Secure` and `__Host-` cookies can only be checked in production over HTTPS. Phase 15 is complete. | Next: Phase 14 (maker-checker framework and adjustments), which should also give staff a way to deal with `needs_review` top-ups. |
