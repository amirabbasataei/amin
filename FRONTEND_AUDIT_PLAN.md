# Amin (Kif) frontend: audit and improvement plan

## Context

`client/` is a Next.js 16 / React 19 / Tailwind v4 wallet app (about 4,000 lines). A non-developer built it with Claude Code as a **browser-only simulation**. All auth, balances, the ledger, fees, rates, KYC and limits live in one React context (`src/lib/store.tsx`), which is persisted to `localStorage`. There is no backend, no git repo, no linter, no tests and no CI. It is now the base for a long-term product of a significant organization, so it has to become a **thin, untrusted client** of a backend the user will write (NestJS, see the decisions below).

Decisions already made:
- **Backend stack: NestJS (TypeScript) on the Fastify adapter, with Postgres.** Go stays the fallback if the organization has Go engineers, or if the ledger later needs to become a separate high-throughput service. Reasons: the client is already strict TypeScript, so types can be generated from the OpenAPI contract; the domain is business rules (KYC, limits, quotes, maker-checker) more than raw throughput; and NestJS has ready-made pieces for sessions, throttling, validation, WebAuthn and queues. Supporting choices: Drizzle or Kysely (or raw SQL) for the ledger, Redis for sessions, rate limits and queues, and an OpenAPI-generated client in `client/`.
- **Backend money rules.** Postgres is the source of truth, with a double-entry, append-only ledger, serializable or row-locked transactions, and a unique constraint for idempotency keys. Amounts are integer minor units in `bigint` or `numeric`, **never JS `number`**. The ledger lives in one isolated module with a small API (`post(entries, idempotencyKey)`) that is the only code allowed to change balances. The ledger and rules engine get tests first.
- **The backend owns everything security-relevant.** That covers sessions (an httpOnly, Secure, SameSite cookie with a server-side store), CSRF, rate limiting, the ledger, balances, quotes (server rate with a short expiry; the client never sends a price), idempotency keys and integer or decimal amounts (no floats). The frontend only calls the API and renders the result.
- **`/admin` moves to a separate app** with its own auth. `/org` stays in the customer app, gated by role on the server.
- **The demo simulation is deleted.** That means DemoPanel, the scenarios, the seed data and the localStorage store. Failure states are tested only with network fixtures inside test files.

Worth keeping: strict TypeScript, the idempotency concept, the three-part error UX (where the money is / what happened / next step), the review-before-confirm invoice flow, a self-hosted font (good for CSP), mostly logical RTL properties, and reduced-motion support.

---

## 1. Inventory: every auth or money decision the browser makes today

Everything below must move behind the OpenAPI contract. The frontend may keep only display and UX hints that come **from** the server. Endpoint names are suggestions.

### 1a. Authentication, session and identity

| # | Where | What the browser decides today | Move to |
|---|---|---|---|
| A1 | `lib/store.tsx:182-191`, `:196` | The whole state (including `signedIn`, `kyc` and balances) is loaded from and saved to `localStorage`, so it can be edited from devtools. | Delete. Use server state only (`GET /me`, `GET /wallet`). |
| A2 | `lib/store.tsx:224` `signIn` | Sets `signedIn: true` with no credential check. | `POST /auth/otp/verify` sets the session cookie. |
| A3 | `lib/store.tsx:225` `signOut` | Flips a boolean. All personal data stays in `localStorage`. | `POST /auth/logout` invalidates the session server-side. The client clears its query cache. |
| A4 | `app/login/page.tsx:35` | Phone "validation" is just counting 11 or more digits. No OTP is sent. | `POST /auth/otp/request` (server validates the number and rate-limits). |
| A5 | `app/login/page.tsx:47-49` | **Any OTP code is accepted** (the hint text even says so). | `POST /auth/otp/verify` with attempt limits and lockout. |
| A6 | `app/login/page.tsx:44`, `store.tsx:224` | "حساب قبلی دارم" ("I have an old account") links a legacy Amian account and pre-fills a phone number with no proof of ownership. | `POST /auth/legacy-link`, verified server-side. |
| A7 | `lib/passkey.ts:6`, `:26-32`, `login/page.tsx:42` | The passkey challenge is generated in the browser and the assertion is never verified. A successful `navigator.credentials.get` just calls `signIn`. | `POST /auth/passkey/login/options` and `/login/verify` (server challenge, server verification, `rpId` set). |
| A8 | `lib/passkey.ts:10-24`, `store.tsx:346`, `settings/page.tsx:17-18` | Passkey registration has no attestation check. The credential ID is stored client-side. It can be added or removed without re-authenticating. | `POST /me/passkeys/options`, `POST /me/passkeys`, `DELETE /me/passkeys/{id}`, behind step-up auth. |
| A9 | `settings/page.tsx:29`, `:52` | The 2FA toggle is local `useState` and does nothing, which is misleading on a security setting. | Real server setting, or remove the toggle. |
| A10 | `components/Shell.tsx:24-33` | Route protection is a client redirect on `state.signedIn`. Every page is a client component shipped to everyone. | UX redirect only, based on `GET /me` returning 401. The API enforces access. |
| A11 | `store.tsx:354` `setKyc`, `verify/page.tsx:23` | **The user raises their own KYC level** with one button. | KYC provider flow: `POST /kyc/{level}/start` and `GET /me` returns the level. |
| A12 | `store.tsx:355` `verifyBank`, `settings/page.tsx:41` | **The user marks their own bank account as verified.** | Server-side IBAN and ownership inquiry: `POST /bank-accounts` returns a status. |
| A13 | `store.tsx:356` `addBank`, `settings/page.tsx:44-47` | No IBAN validation. The owner is assumed to be the user's own name. | `POST /bank-accounts` (server validates mod-97 and the owner match). |
| A14 | `store.tsx:367` `decide`, `admin/page.tsx:32` | Any user can approve or reject maker-checker requests (`checker: "شما"`, which means "you"). | Separate admin app and admin API, with an enforced four-eyes rule. |
| A15 | `admin/page.tsx:26`, `:73` | Looks up transactions by reference and "freezes" users. Compliance data is hard-coded. | Admin app and API. |
| A16 | `org/page.tsx:52`, `:38`, `:43` | Adds org members and assigns roles client-side. The withdraw and distribute buttons have no permission check. | `/orgs/{id}/members` and `/orgs/{id}/...` with role checks on the server. |
| A17 | `store.tsx:365` `setMigration`, `migration/page.tsx:42-73` | The client moves itself through migration stages, which controls read-only mode (`store.tsx:46`). "همه‌چیز درست است" ("everything is correct") confirms reconciliation. | `GET /migration` (stage, schedule, report) and `POST /migration/confirm`. |
| A18 | `store.tsx:226`, `:348-364` `reset`, `settlePending`, `setScenario` | Resets all data, settles pending top-ups, freezes or unfreezes funds and picks the gateway outcome. | Delete (demo). |
| A19 | `store.tsx:368` `addDispute`, `activity/[id]/page.tsx:31`, `migration/page.tsx:75` | Disputes are created only in local state. | `POST /disputes`. |
| A20 | `store.tsx:366` `markRead`, `notifications/page.tsx:11` | Notifications live only in local state. | `GET /notifications` and `POST /notifications/read`. |

### 1b. Authorization rules engine (`check()`, `lib/store.tsx:69-116`)

Every branch here is an authorization decision. On the server it becomes a problem+json error code, and the frontend maps each code to the existing three-part Persian copy.

| Line | Rule | Suggested error code |
|---|---|---|
| `:74-77` | Migration read-only (`moving` and any stage other than `done`) | `ACCOUNT_READ_ONLY` |
| `:78-79` | Product outage (Amian or Qatreh) | `PRODUCT_UNAVAILABLE` |
| `:80-83` | Frozen account, frozen holding | `FUNDS_FROZEN` |
| `:84-87` | Pocket lock (checked against the **client clock**) | `POCKET_LOCKED {until}` |
| `:88-89` | Minimum KYC per asset | `KYC_REQUIRED {level}` |
| `:93-97` | Withdraw only to a verified bank account | `BANK_UNVERIFIED` |
| `:98-105` | Daily withdraw and transaction limits (`usedToday` **never resets**) | `DAILY_LIMIT {remaining}` |
| `:107-112` | Asset not transferable, holding pending or pledged | `ASSET_RULE` |
| `:113-114` | Insufficient funds | `INSUFFICIENT_FUNDS {available}` |

Pages call `check()` to enable or disable confirm buttons: `withdraw:20-21`, `topup:14,31,34`, `move:23`, `convert:21`, `gold:23`, `pay:21-22`, `scan:19-20`, `gift:42`, `give:27-28`, `assets/[id]/trade:40` and `pockets/[id]/move:34`. These call sites are inconsistent, which shows why rules can't live in the client:
- `/convert` calls `check()` without an amount, so it **skips the limit and funds checks** (`convert/page.tsx:21`, `:47-50`).
- `runSchedule` (`store.tsx:308-325`), `splitNow` (`:294`) and `redeemGift` (`:337`) never call `check()`.
- Pages build their own `Block` objects that duplicate the rules: `withdraw:28`, `topup:21`, `pockets/[id]/move:37`, `convert:24-25`.

### 1c. Ledger, balances and money movement (`lib/store.tsx`)

| Line | Decision | Move to |
|---|---|---|
| `:201-219` `post()` | Creates ledger entries and stores idempotency keys in client state (`usedKeys`). Generates the transaction reference with `Math.random` (`:15`) and the timestamp from the client clock (`:16`). Does the daily-usage accounting. | Server ledger. `Idempotency-Key` header on every mutation. |
| `:120-135` `credit`, `debit`, `roundInto` | Changes balances in floating point. `debit` has **no negative-balance guard**. | Server ledger, with double entry and integer minor units. |
| `:18`, `:20-29` `valueOf`, `totals` | Portfolio valuation and the "withdrawable" amount, using client-side prices. | `GET /wallet` returns server-computed values. |
| `:31-32` `sourcesOf` | Decides which holdings are spendable. | `GET /wallet` returns `allowedActions` for each holding. |
| `:40-44` `roundUpOf` | Calculates the round-up savings amount. | Included in the server quote. |
| `:227-242` `topup` | Picks the gateway result client-side, applies the split rule and **credits money with no bank callback**. | `POST /topups` returns a PSP redirect. Server-verified callback. `GET /topups/{id}`. |
| `:243-248` `withdraw` | Fixed fee and the bounce decision. | `POST /quotes` then `POST /withdrawals {quoteId, bankAccountId}` with step-up auth. |
| `:249-253` `move` | Moves between pockets, carrying lock state. | `POST /transfers`. |
| `:254-263` `convert` | Rate taken from `seed.ts` prices, fee from `CONVERT_FEE_PCT`, received amount as a float. | `POST /quotes` then `POST /conversions {quoteId}`. |
| `:264-277` `goldBuy`, `goldSell` | Price and fee calculated in the client. | Quote, then `POST /gold/orders`. |
| `:278-285` `invest` | Fee, token count and unlock date (from the client clock). | Quote, then `POST /investments`. |
| `:286-291` `give` | Charges a fee, but credits tokens on the **gross** amount, so the ledger is inconsistent. | Quote, then `POST /donations`. |
| `:294-304` `splitNow` | Splits claimable profit between pockets. | `POST /profits/{id}/split`. |
| `:305-325` schedules, `runSchedule` | The **recurring payment scheduler runs in the browser** when a button is clicked. The next date is computed in the client. | Server scheduler. CRUD at `/schedules`. |
| `:292-293` `setRoundUp`, `setSplit` | Preferences that are applied client-side. | `PUT /automation/round-up` and `PUT /automation/split`. The server applies them. |
| `:326` `lockPocket`, `:347` `createPocket` | The lock is a client field that can be removed by editing state. | `POST /pockets` and `POST /pockets/{id}/lock` (irreversible, enforced on the server). |
| `:327-331` `payQr` | Merchant comes from a hard-coded list. No QR payload verification. | `POST /qr-payments {qrPayload, amount}`; the server verifies the merchant. |
| `:332-336` `sendGift` | **Gift code generated with `Math.random`.** | `POST /gifts`; the server uses a CSPRNG. |
| `:337-345` `redeemGift` | Local lookup with no rate limit. A user can redeem their own code. | `POST /gifts/redeem`, rate-limited. |
| `:14` `newKey` | Idempotency key from `Math.random`. `AutoSettings.tsx:19` reuses **one key for every split**, so the second split silently does nothing. | Client creates `crypto.randomUUID()` per user intent and sends it as the `Idempotency-Key` header. |

### 1d. Domain config and money math in the client

- `lib/seed.ts:8-89` `ASSETS`: prices and rules (transferable, withdrawable, convertTo, lockDays, minKyc, feePct). These move to `GET /assets` for display only. Rules arrive as `allowedActions`, and prices only inside quotes.
- `seed.ts:91` `asset()` **falls back to rial for an unknown ID**, so an unknown asset would be displayed as rial.
- `seed.ts:93-100`: `LIMITS`, `WITHDRAW_FEE`, `CONVERT_FEE_PCT`. These move to `GET /me/limits` and into quotes.
- `seed.ts:108-118` `MERCHANTS`, `PROJECTS`, `PLANS`, and `give/page.tsx:8-11` impact data: from the API.
- `seed.ts:120-202` `seedState`: all user data. Delete it.
- Hard-coded financial reports: `migration/page.tsx:12-14` (the reconciliation report always says "matches"), `admin/page.tsx:10-19` and `org/page.tsx:7-19`. These come from the API or the admin app.
- Fee, rate and received-amount calculations in pages, which **disagree with each other**: `withdraw:19,51`, `convert:26-29`, `gold:21-22`, `pay:20,56`, `scan:21`, `gift:42`, `give:26`, `trade:36-39` and `pockets/[id]/move:32-33`. Crypto conversion charges 0.3% (`CONVERT_FEE_PCT`) while the asset rules say 0.5%.
- `gold/page.tsx:16,25-30`: the 60-second "rate validity" is a client timer, and "get a new rate" only resets the timer. Use the server quote's `expiresAt` instead.
- Client-only minimums and bounds: `topup:36` (minimum 10,000 rial), `move:43` and `AutoSettings.tsx:30-34` (split must total 100% or less).
- Valuation in components: `home/page.tsx:23-25`, `AssetCard.tsx:27-33`, `PocketCard.tsx:75-81` and `ui.tsx:251-262` (`StateBar`).
- Amount input: `format.ts:14-22` `parseAmount` returns a JS `Number` (float). Send a normalized decimal **string** instead.
- Client clock used for business logic: `isPocketLocked`, `unlockAt`, schedule dates, and `migration/page.tsx:21` (the migration date is recalculated on every render).

**Suggested contract conventions**, for the backend to decide:
- Errors are RFC 9457 problem+json with a `code` and `params`.
- Amounts are strings: integer rial, or a decimal with `decimals`.
- Every mutation takes an `Idempotency-Key`.
- Every quote-based operation has a two-step `POST /quotes` → `POST /<operation> {quoteId}`.
- Holdings and pockets carry `allowedActions` and reasons, so the UI never re-implements rules.
- CSRF uses a token header on state-changing requests, in whatever form the backend chooses.

---

## 2. Frontend code-quality issues (summary)

- **God module.** `lib/store.tsx` mixes persistence, ledger, rules, copy and about 40 API methods in a single context, so every change re-renders the whole app. `components/ui.tsx` (337 lines) mixes primitives with domain components (`SourcePicker`, `Receipt`, and `TxRow` all use `useWallet`) and hooks.
- **The operation flow is copy-pasted in 11 pages** (withdraw, topup, move, convert, gold, pay, scan, gift, give, assets/[id]/trade, pockets/[id]/move). Each repeats `key`, `step`, `res`, `v`/`n`, `check`, `Invoice`, `Receipt` and `Blocker`.
- **Other duplication:**
  - Tabs or segmented controls are implemented 4 ways (`gold:37`, `gift:56`, `admin:41`, `Deck:57`).
  - Switches 3 ways (`AutoSettings:8`, `DemoPanel:12`, the `settings:52` checkbox).
  - Color picker twice (`gift:76`, `pockets:34`).
  - Action tile 3 times (`assets/[id]:27`, `pockets/[id]:19`, `home` `Round`).
  - Holding `<select>` twice (`move:33`, `convert:39`).
  - Progress bar 4 times.
  - Key/value list rows about 15 times.
  - `pName` helper 4 or more times.
  - Account nav lists twice, and they have already drifted apart (`AccountMenu.tsx:11`, `profile/page.tsx:10`).
  - Transaction-type metadata twice (`ui.tsx:273`, `activity/page.tsx:9`).
- **Hard-coded IDs and names as logic:**
  - `"main"`, `"emergency"`, `"fgold"→"fund-gold"` (`pockets/[id]/move:21`).
  - `p.name === "کریمان"` (`pockets/[id]:52`).
  - Transactions filtered by pocket *name* string (`pockets/[id]:33`, `assets/[id]:23`).
- **About 120 hex color literals** in TSX instead of theme tokens.
- **Accessibility:**
  - `Field` wraps `SourcePicker` buttons inside a `<label>`, so pages hand-roll labels instead (`scan:38`, `gift:73`, `trade:51`, `pockets/[id]/move:49`).
  - The modals and drawers (DemoPanel, mobile account sheet) have no focus trap, no `aria-modal` and no Escape key.
  - `role="tab"` is used without tab panels or arrow-key support.
  - `text-left` in `ui.tsx:154` breaks the RTL rule.
  - Icon `aria-label`s are in English.
- **Routing.** A flat `app/` folder with auth gating done by pathname checks in `Shell`. `useQueryParam` works around `useSearchParams`/Suspense. No `error.tsx` or `global-error.tsx`.
- **Platform security.**
  - No security headers or CSP, which leaves a financial UI open to clickjacking.
  - `PRODUCT_SITES` falls back to `http://localhost:3000` in production (`seed.ts:105`).
  - CSV export has formula injection risk and no field quoting (`activity/page.tsx:23-30`); transaction titles contain user input, such as gift recipient names.
  - `Notice.href` and `Block.action.href` are rendered as links without validation.
- **Tooling.** No git, lint, formatter, tests or CI. Dev dependencies use caret ranges.

---

## 3. Plan

### Phase 0: Guardrails (do first, with no behavior change)
1. `git init`, protect `main`, require PRs, and add `CODEOWNERS` covering the security-sensitive paths: `next.config.ts`, `src/proxy.ts`, `src/lib/api/**` and `src/features/auth/**`.
2. Tooling:
   - ESLint (`eslint-config-next`, `typescript-eslint` strict, `jsx-a11y`, `react-hooks`) and Prettier.
   - Turn on `noUncheckedIndexedAccess` in `tsconfig.json`, and drop `allowJs`.
   - Vitest with Testing Library, and Playwright.
   - Pin exact dependency versions and add `engines` and `.nvmrc`.
3. CI gates: `typecheck`, `lint`, `test`, `build`, `npm audit --omit=dev` (or osv-scanner), gitleaks, and jscpd (fail the build on new duplication above a threshold). Add Renovate.
4. Rewrite `client/CLAUDE.md`. This matters because the frontend is developed with Claude Code, so CLAUDE.md is the main guardrail. It should state:
   - No auth or money logic in the frontend.
   - No sensitive data in browser storage.
   - Check `components/ui` before creating any component.
   - Every money operation uses `OperationFlow`.
   - API calls go only through `lib/api`.
   - Folder boundaries.
   - Add a PR checklist.

### Phase 1: Remove dangerous surface (frontend only, no backend needed)
1. Delete the demo:
   - `components/DemoPanel.tsx`, the "سناریوهای نمایشی" (demo scenarios) menu items in `AccountMenu.tsx:38` and `profile/page.tsx:33`.
   - In the store: `setScenario`, `reset`, `settlePending`, `state.scenario` and the `Scenario` type.
   - The "any code accepted" hint.
   - `seed.ts` and the store stay **only** as a temporary data source until Phase 3 replaces them, and are then deleted.
2. Delete `/admin` from this app, along with its nav entries. Write its requirements (support lookup, reconciliation, maker-checker, compliance freeze) into a short brief for the separate admin app.
3. Security headers:
   - In `next.config.ts`: `poweredByHeader: false`; a `headers()` block with HSTS, `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, a restrictive `Permissions-Policy` (`camera=(self)` only once QR scanning is real) and COOP.
   - A CSP with a per-request nonce in `src/proxy.ts` (the Next 16 replacement for middleware; see `node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md`). It should include `frame-ancestors 'none'` and `connect-src` limited to the API origin.
4. `src/lib/env.ts`: validate public env vars at build time with zod and fail the build if any are missing. Remove the `localhost` fallback.
5. `src/lib/safe-href.ts`: allow only same-origin relative paths for links that come from data.
6. CSV export: quote every field and neutralize leading `= + - @ \t \r`. Later, replace it with a server-generated statement.

### Phase 2: Restructure and build the reusable component system (still on the temporary store, so the API migration touches far fewer places)

Target layout (kept flat on purpose):
```
src/
  app/
    (public)/          page.tsx (landing), login/
    (app)/             layout.tsx (Shell + UX auth redirect), home/, activity/, assets/, pockets/, topup/, withdraw/, …, org/
    error.tsx, global-error.tsx, not-found.tsx
  components/ui/       dumb primitives; may not import features/ or lib/api
  features/
    operations/        OperationFlow, useOperation, Invoice, Receipt, Blocker, problem-messages.ts
    wallet/            SourcePicker, HoldingSelect, StateBar, selectors.ts
    activity/          TxRow, tx-meta.ts, tags.ts, csv.ts
    pockets/           PocketCard, CardFace, AutomationSettings
    assets/            AssetCard
    auth/              LoginForm, passkey.ts, StepUpDialog
  lib/                 format.ts, money.ts, validation.ts, env.ts, nav.ts, safe-href.ts, api/ (Phase 3)
```

**`components/ui` primitives.** Each one replaces the duplicates listed in §2:
- `Button` and `LinkButton` (existing)
- `Field` (label mode, plus a `fieldset`/`legend` mode for compound controls), `TextInput`, `Select`, `AmountInput`
- `SegmentedControl` (ARIA tabs with arrow keys), `Switch`, `ChipGroup`, `SwatchPicker`
- `ProgressBar`, `ListRow`, `KeyValueList` (replaces `Rows`), `Card` (replaces `Sheet`)
- `Banner`, `Pill`, `Empty`, `Page`, `PageHead`, `Section`
- `Dialog`/`Drawer` with a focus trap, Escape to close and `aria-modal`
- `ActionTile`

**Core deduplication: `features/operations/`.**
- `useOperation({ quote, submit })` owns:
  - the idempotency key (`crypto.randomUUID()`, created per intent and regenerated after the operation finishes or the form is edited)
  - the step state (form → review → result)
  - a quote-expiry countdown from the server's `expiresAt`
  - double-submit prevention
  - mapping problem codes to `Blocker` copy
- `<OperationFlow>` renders the form slot, `Invoice` from the quote, the expired state, `Blocker`, and `Receipt` (or pending).
- Each of the 11 operation pages shrinks to its form fields plus an invoice-row mapper.
- All three-part Persian messages move out of `check()` into one `problem-messages.ts`, keyed by error code.

**Other cleanups:**
- One `lib/nav.ts`, used by both `AccountMenu` and the profile page.
- One `tx-meta.ts` holding each transaction type's icon, color token and label.
- Replace hex literals with `@theme` tokens in `globals.css`.
- Use IDs and kinds instead of name strings for pockets and transactions.
- Replace `useQueryParam` with `useSearchParams` inside a Suspense boundary.
- Fix the RTL `text-left`.

**Prevent duplication from coming back** (enforced, not just documented):
- ESLint `no-restricted-imports` boundaries: `components/ui` cannot import `features/` or `lib/api`; `app/**` cannot import `lib/api/client` directly.
- `no-restricted-syntax`: ban raw `<button>`, `<input>` and `<select>` JSX in `src/app/**` (pages only compose), and ban hex color literals in `.tsx`.
- jscpd in CI and the CLAUDE.md rules from Phase 0.
- A short `components/ui/README.md` listing each primitive and when to use it. No Storybook for now; reconsider if sibling apps (Qatreh, Amian) start sharing the library.

### Phase 3: API integration (as backend endpoints land, contract-first)
1. Generate the OpenAPI types into `src/lib/api/schema.d.ts` with `openapi-typescript`, and use `openapi-fetch` as a small typed client in `lib/api/client.ts`. The client handles:
   - `credentials: "include"`
   - the CSRF header on non-GET requests
   - the `Idempotency-Key` header on mutations
   - an `AbortController` timeout
   - parsing problem+json into a typed `ApiError {code, params}`
   - redirecting to `/login` on 401
   - no automatic retries on POST
2. Use TanStack Query for server state, through feature hooks (`useWalletQuery`, `useTransactions`, `useQuote`, …). Mutations invalidate the wallet and transaction queries. On logout, call `queryClient.clear()`.
3. Then **delete** `lib/store.tsx`, `lib/seed.ts`, `check()` and the domain parts of `lib/types.ts` (generated schema types replace them).
4. Money:
   - `lib/money.ts` works on decimal strings or `bigint` minor units, and is used only for display and simple UX comparisons. The frontend does no fee or rate math at all.
   - `AmountInput` emits a normalized decimal string.
5. Top-up: redirect to the PSP. A `/topup/return` page polls `GET /topups/{id}` and never trusts the return-URL parameters.
6. Step-up auth: a reusable `StepUpDialog` (OTP or passkey), used whenever the API answers `STEP_UP_REQUIRED`. Expected for withdrawals, bank-account changes, passkey changes and gifts.
7. Passkeys: `features/auth/passkey.ts` becomes a thin wrapper around the server's options and verify endpoints, using `@simplewebauthn/browser`.
8. `/org`: role-gated by the API. The UI hides actions based on `allowedActions` from the server.

### Phase 4: Tests and operations
- **Unit tests:** `format`, `money`, `validation` (IBAN, mobile number), `csv`, `safe-href` and `problem-messages`.
- **Component tests:** the `ui` primitives and every `OperationFlow` state (form, review, expired, blocked, pending, success, double-click).
- **Playwright end-to-end tests:** login, top-up redirect, withdraw with step-up, convert with an expired quote, and every error code. Failure states are simulated with `page.route` fixtures inside the test files only, never in shipped code. Add an axe accessibility check on every page.
- **Operations:** `error.tsx` boundaries and error monitoring with PII scrubbing (no IBAN, phone number or amounts in logs).

---

## 4. Verification

- On every phase: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, and CI green (including audit, gitleaks and jscpd).
- **Phase 1:**
  - `curl -sI http://localhost:3100/home` shows CSP (with a nonce), HSTS, `X-Content-Type-Options` and `Referrer-Policy`, and no `X-Powered-By`.
  - `grep -r "سناریوهای نمایشی\|پنل تیم‌های داخلی" .next/static` (the demo-panel and admin-panel labels) returns nothing.
  - `/admin` returns 404.
- **Phase 2:**
  - Click through all 11 operation pages manually in the dev server (`npm run dev`) and compare against the current behavior.
  - The jscpd duplication report goes down.
  - Lint fails if a raw `<button>` is added to `src/app/**`.
- **Phase 3:**
  - `grep -rn "localStorage\|Math.random\|priceRial\|feePct" src` returns only UI-preference uses.
  - In the browser devtools Application tab, nothing sensitive is stored and the session cookie is httpOnly.
  - Playwright passes against the real API in staging.
- **Phase 4:** the Playwright and axe suites run in CI on every PR.
