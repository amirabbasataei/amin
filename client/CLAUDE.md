# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

"Kif" (کیف) / "Amin" (امین): a **frontend-only demo** of a Persian (RTL, `lang="fa"`) multi-asset wallet. It has no backend and no tests yet. All data is simulated in the browser. It is meant to sit next to sibling projects: "Qatreh/Kariman" (charity, port 3000) and "Amian" (crowdfunding); `PRODUCT_SITES` in `src/lib/seed.ts` points to them.

The parent folder (`amin/`) holds this `client/` app and the `backend/` API. Nothing is wired between them yet, and `WalletApi` in `store.tsx` is where a backend would plug in. The planned backend is NestJS (Fastify, Postgres, double-entry ledger, integer money amounts), exposed through an OpenAPI contract; see `../FRONTEND_AUDIT_PLAN.md` for the decisions and the list of client logic that must move server-side. Imports use the `@/*` alias for `src/*`.

This Next.js (16.x) and React (19.x) differ from older versions. Read the relevant guide in `node_modules/next/dist/docs/` before writing Next-specific code. The app uses the App Router and Tailwind v4 (CSS-first config in `globals.css`, no `tailwind.config`).
 
## Commands

```
npm run dev         # next dev -p 3100  (start-dev.bat does this on Windows and opens the browser)
npm run build       # next build
npm run start       # next start -p 3100
npm run typecheck   # tsc --noEmit
npm run lint        # eslint (flat config, eslint-config-next + typescript-eslint strict + jsx-a11y)
npm test            # vitest run (jsdom + Testing Library); config in vitest.config.mts
```

This package is an npm workspace (name `kif`): install and run the full gate from the repo root (`npm run typecheck && npm run lint && npm test && npm run build`). Tests live next to the code as `*.test.ts(x)`; `vitest.config.mts` sets the three `NEXT_PUBLIC_*` vars, so tests don't need `.env.local`. `next.config.ts` pins `turbopack.root` and `outputFileTracingRoot` to the repo root, where the single lockfile lives.

Lint: the legacy code violates several rules (non-null assertions, React Compiler rules such as `set-state-in-effect`, `static-components`, `purity`); all `jsx-a11y` rules are `error` since Phase 2 and `react-hooks/use-memo` since Phase 3. They are `warn` in `eslint.config.mjs` (`legacyWarn`). Don't add new violations, and promote a rule to `error` once its warnings are gone. `tsconfig.json` has `noUncheckedIndexedAccess` on and no `allowJs`.

## Language and copy

All user-facing strings are Persian, written in informal spoken tone. The `persian-copy-review` skill exists for reviewing copy. Always render numbers through `src/lib/format.ts` (`fa`, `rial`, `faDigits`, `date`, ...) so digits are Persian. Use logical Tailwind properties (`start`/`end`, `ms`/`me`, `inset-inline-*`) rather than left/right, since the layout is RTL.

## Architecture

**Single state container: `src/lib/store.tsx`.** `WalletProvider` (mounted in `app/layout.tsx`, wrapped around `Shell`) holds one `WalletState` (`lib/types.ts`) and exposes the `WalletApi` interface via `useWallet()`. This file is the core of the app:

- State is persisted to `localStorage` under `kif-demo-state`. On load, a stored state is used only if its `version` equals `seedState().version` in `seed.ts`. **Bump that version whenever the shape or seed of `WalletState` changes**, or stale browsers will keep the old state.
- State is read through `ref.current` (not the React state) inside mutators, and every change goes through `commit()`, which updates the ref, React state and localStorage.
- Money-moving operations (`topup`, `withdraw`, `move`, `convert`, `goldBuy`, `invest`, `give`, `payQr`, `sendGift`, ...) go through the internal `post(key, build)`. It is idempotent: a repeated idempotency key (`newKey()`) returns the previous `Tx` instead of re-applying. `build` returns the new `holdings`, a `Tx` draft, optional `used` (daily-limit consumption), `notice` and `extra` state patches.
- Balances are `Holding`s: one row per `(pocketId, assetId, state[, unlockAt])`, with `state` in `free | blocked | locked | pending | pledged | claimable`. Use the `credit`/`debit` helpers, which merge and prune rows. Don't mutate holdings directly.
- `WalletApi` is meant as the seam for a real backend: the README says to replace these methods with API calls.

**Rules engine: `check(state, input)` in `store.tsx`.** Pages call it before enabling or confirming any operation. It returns `{ ok: true }` or a `Block` with `title`/`where`/`what`/`next` (a fixed three-part message format: where is my money, what happened, what to do) and an optional action link. Blocks come from migration stage, demo scenarios, frozen holdings, locked pockets, KYC level, daily limits, asset rules and funds. Put new restrictions here rather than in pages.

**Errors are codes, not copy (Phase 3).** `check()` returns `{ ok: false, problem }` where `Problem` (`lib/problem.ts`) is an error code plus params, mirroring the backend's problem+json (`ACCOUNT_READ_ONLY`, `FUNDS_FROZEN`, `POCKET_LOCKED`, `KYC_REQUIRED`, `BANK_UNVERIFIED`, `DAILY_LIMIT`, `ASSET_RULE`, `INSUFFICIENT_FUNDS`, ...). The only place that turns a code into the three-part Persian message is `features/operations/problem-messages.ts`; add a code to `Problem` and a case there (the test fails to typecheck until you also add a sample). Store methods return `Result = { ok: true; tx } | { ok: false; problem }`. Never build a message object in a page: pass a `Problem` to `<Blocker problem={...}>` or to `OperationFlow`. `problemOf(check(...))` gives `Problem | null`.

**Domain config: `src/lib/seed.ts`.** Assets (`ASSETS`, with per-asset `rules`: transferable, withdrawable, lock days, minimum KYC, fee %), KYC `LIMITS`, fees, projects, plans, merchants and the initial `seedState()`. All prices, fees and limits are placeholders. Assets with `countsInTotal: false` (charity/waqf) are excluded from the wallet total.

**Product model.** Four `ProductId`s (`kif`, `amian`, `qatreh`, `gold`). Pockets (`system` | `goal` | `org`) group holdings. `Pocket.chainAddresses` is reserved for future blockchain mapping, and asset IDs are intentionally network-independent.

**No demo scenarios.** `DemoPanel`, `state.scenario` and the gateway/bounce/frozen/outage switches were deleted in Phase 1; a top-up always succeeds and a withdrawal is always pending in the temporary store. Failure states are tested later with network fixtures inside test files only, never in shipped code. `isReadOnly(migration)` still blocks all operations unless the migration stage is `done`.

**Platform security (Phase 1).**
- `src/proxy.ts` sets a per-request nonce CSP (`frame-ancestors 'none'`, `connect-src` limited to `NEXT_PUBLIC_API_URL`). Because the nonce is per request, every page renders dynamically: the root layout awaits `connection()`. Don't add inline `<script>`/`<style>` tags, third-party origins or `unsafe-inline` for scripts; extend the CSP in `proxy.ts` instead.
- Static headers (HSTS, nosniff, Referrer-Policy, Permissions-Policy, COOP, X-Frame-Options) and `poweredByHeader: false` live in `next.config.ts`.
- `src/lib/env.ts` validates the public env vars with zod at build time (`next.config.ts` imports it). All are required, with no fallbacks; see `.env.example`. Add new `NEXT_PUBLIC_*` vars there, written out in full so Next can inline them.
- Links that come from data go through `safeHref` (`src/lib/safe-href.ts`, same-origin relative paths only). CSV is built with `toCsv` (`src/lib/csv.ts`), which quotes every field and neutralizes formula prefixes.
- The admin panel is not part of this app; it lives in the separate `admin/` app (DEVELOPMENT_PLAN.md §6).

**UI layer.**
- `src/app/` has two route groups: `(public)` (landing, `/login`, which has its own `LoginGate`) and `(app)` (everything behind sign-in, wrapped by `features/shell/AppShell` in `(app)/layout.tsx`). Root has `error.tsx`, `global-error.tsx`, `not-found.tsx`. Pages are client components (`/home`, `/topup`, `/withdraw`, `/move`, `/convert`, `/gold`, `/crypto`, `/pay`, `/scan`, `/gift`, `/give`, `/auto`, `/verify`, `/migration`, `/org`, ...), plus dynamic routes `assets/[id]`, `assets/[id]/trade`, `pockets/[id]`, `pockets/[id]/move`, `activity/[id]`.
- `features/shell/AppShell` is the auth and navigation gate for `(app)`: splash until `ready`, redirect to `/` when not signed in, top bar, mobile tabs and the account drawer. Navigation lists live in `lib/nav.ts`. `app/template.tsx` adds the page-enter animation.
- `components/ui/*` holds the dumb primitives (see `components/ui/README.md`: check it before writing any UI). Domain components live in `features/` (`operations`: OperationFlow/useOperation/Invoice/Receipt/Blocker/problem-messages; `wallet`: SourcePicker/HoldingSelect/StateBar; `activity`: TxRow, `tx-meta.ts`, tags, CSV export; `pockets`; `assets`; `auth`; `shell`). ESLint enforces: `components/ui` imports no `features/`, store, seed or `lib/api`; `src/app/**` has no raw `<button>/<input>/<select>`; no hex colours in TSX under app, ui and features (add a token to `@theme`). Persian formatting is in `packages/fa-kit`, re-exported by `lib/format.ts`.
- **Every money operation runs through `OperationFlow` (Phase 3)**, never a hand-rolled form/review/receipt. A page (see `app/(app)/withdraw/page.tsx`) calls `useOperation()` and renders `<OperationFlow op head gate problem form invoice done />`: `form`, `invoice` and `done` are functions evaluated only in their own step; `gate` blocks before the form, `problem` blocks at review (both come from `problemOf(check(...))`); the form's button calls `op.toReview`; the invoice's `submit: (key) => w.something(key, ...)` is the only place that moves money. `frame` wraps the form/review (tabs, notices); `done` may return a heading/note, a `problem` (accepted but failed or returned), or a `custom` result. `useOperation({ quoteSeconds })` adds the expiry countdown.
- **Idempotency keys come from `useOperation`, one `crypto.randomUUID()` per intent** (`lib/idempotency.ts`): kept while the same request is retried, replaced on `back`/`reset`/`refreshQuote` and after success; double submits are ignored. Outside a flow (a one-click action) mint one with `newIdempotencyKey()` per click. Never `useMemo` a key, and never share one between two operations.
- **Passkeys and step-up (Phase 9).** `features/auth/passkey.ts` runs the browser ceremonies with `@simplewebauthn/browser` and nothing else: the server makes the challenge and verifies the signature, so the browser decides nothing and **stores nothing** about a passkey (the demo's `passkeyId` in the store is gone, and so are the demo registration, the demo "sign in with fingerprint" button and the fake 2FA switch; audit A7-A9). It takes a `PasskeyApi` (registration/login/step-up options and verify calls) so the file never touches the network; the API client of Phase 12 implements it over `/auth/passkey/login/*`, `/me/passkeys*`, `/auth/step-up/passkey*`. `StepUpDialog` (`features/auth`) is what to open when any call answers `401 STEP_UP_REQUIRED`: pass the problem's `purpose` and `methods`, and retry the call in `onDone` **with the same idempotency key** (nothing happened the first time). `auth-problems.ts` is the only place where OTP/passkey/step-up codes become copy (one sentence; no balance is involved, so not the three-part format). The `pocket_lock` purpose (Phase 11) guards `POST /pockets/{id}/lock`; `StepUpPurpose` here and the copy in `StepUpDialog` must stay in step with the backend's `STEP_UP_PURPOSES`. Phase 12 still has to mount a passkeys list in settings and the passkey button on the login page, built on these.
- **`e2e-live/` (Phase 9)** is a Playwright check against a RUNNING API, not part of `npm test`: `npm run test:e2e-live -w kif` with `LIVE_API_URL` and `LIVE_SMS_LOG` (see `playwright.live.config.ts`). It bundles the real `passkey.ts` with esbuild into a page served on port 3100 (the customer origin) and drives Chromium's virtual authenticator. Locally without Redis: `npm run live-server -w amin-backend`, with `LIVE_SMS_LOG` pointing at a file; on Ubuntu it runs in `scripts/ubuntu-verify.sh` section 10d. The harness serves its page from a real socket because Chrome's local-network-access check refuses API calls from a `page.route`-fulfilled page.
- Theme tokens (lapis/firoozeh/ink/etc.) live in `@theme` in `globals.css`. Balance states are distinguished by texture as well as colour (`.st-*` classes).
- Font: `@fontsource-variable/estedad`.
