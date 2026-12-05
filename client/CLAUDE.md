# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

The customer app of "Kif" (کیف) / "Amin" (امین): a Persian (RTL, `lang="fa"`) multi-asset wallet. It is a **thin, untrusted client** of the public API in `../backend` (port 4000). Sign-in, every read of the customer's own data (Phase 12) and top-up (Phase 15) go to the API; the other money **operation screens** still run on a temporary in-memory sample until their phases connect them. It sits next to sibling products "Qatreh/Kariman" (charity) and "Amian" (crowdfunding); `PRODUCT_SITES` in `src/lib/product-sites.ts` points to them. The rules in `../FRONTEND_AUDIT_PLAN.md` apply: no auth or money logic and no sensitive data in the browser. Imports use the `@/*` alias for `src/*`.

This Next.js (16.x) and React (19.x) differ from older versions. Read the relevant guide in `node_modules/next/dist/docs/` before writing Next-specific code. The app uses the App Router and Tailwind v4 (CSS-first config in `globals.css`, no `tailwind.config`).

## Commands

```
npm run dev            # next dev -p 3100  (start-dev.bat does this on Windows and opens the browser)
npm run build          # next build (needs the three NEXT_PUBLIC_* vars)
npm run start          # next start -p 3100
npm run typecheck      # tsc --noEmit
npm run lint           # eslint (flat config, eslint-config-next + typescript-eslint strict + jsx-a11y)
npm test               # vitest run (jsdom + Testing Library); config in vitest.config.mts
npm run test:e2e-app   # the built app in Chromium against a RUNNING API (see Tests)
npm run test:e2e-live  # passkey.ts alone against a RUNNING API
```

This package is an npm workspace (name `kif`): install and run the full gate from the repo root (`npm run typecheck && npm run lint && npm test && npm run build`). `next.config.ts` pins `turbopack.root` and `outputFileTracingRoot` to the repo root, where the single lockfile lives. The app needs the API running to be of any use: in development sign in with any valid mobile number and read the code from the backend log.

Lint: the legacy code violates several rules (non-null assertions, React Compiler rules such as `set-state-in-effect`, `static-components`, `purity`); all `jsx-a11y` rules are `error` since Phase 2 and `react-hooks/use-memo` since Phase 3. They are `warn` in `eslint.config.mjs` (`legacyWarn`). Don't add new violations, and promote a rule to `error` once its warnings are gone. `tsconfig.json` still has `allowJs: true` and no `noUncheckedIndexedAccess` of its own (turning it on needs its own pass).

## Language and copy

All user-facing strings are Persian, written in informal spoken tone. The `persian-copy-review` skill exists for reviewing copy. Always render numbers through `src/lib/format.ts` (a re-export of `@amin/fa-kit`) so digits are Persian. Use logical Tailwind properties (`start`/`end`, `ms`/`me`, `inset-inline-*`) rather than left/right, since the layout is RTL. Identifiers and masked numbers (IBANs, references, phone numbers) are left-to-right text: wrap them in `<bdi dir="ltr">` or `isolateLtr`, or the digit groups show in the wrong order.

## The API (Phase 12)

- **Only `lib/api/client.ts` talks to the network** (`openapi-fetch` over the generated `@amin/contracts` types). It sends cookies, adds `X-CSRF-Token` to every non-GET (fetched from `GET /csrf`, replaced by the `csrfToken` a sign-in returns, dropped on a lost session), applies a 15 s timeout, turns problem+json into `ApiError {code, params, requestId, status}` (`NETWORK`/`TIMEOUT`/`UNKNOWN` come from the browser) and **never retries a failed POST**. A 401 `UNAUTHENTICATED` calls the handler `AppShell` registers. Call sites use `intentHeaders(key)` or `CSRF_PLACEHOLDER` for the generated header types; pages may not import the client (ESLint). Response types are in `lib/api/types.ts`; after a backend change run `npm run contracts` at the root.
- **Server state is TanStack Query** (`lib/api/query.ts`: only `NETWORK`/`TIMEOUT` reads retry; mutations never). Hooks live with their feature: `features/auth/hooks.ts` (`useMe`, sign-in, logout), `features/wallet/hooks.ts` (`useWallet`, `useAssets`, `usePockets`, `useTransactions`, `useTransaction`, `useLookup`), `features/kyc/api.ts`, `features/banking/api.ts`, `features/pockets/api.ts`, `features/topup/api.ts`. A mutation invalidates what it makes stale; sign-out calls `queryClient.clear()`. Render reads through `<Loaded queries={{...}}>` (`features/errors/QueryState.tsx`): spinner, error with request id and retry, or the data.
- **Idempotency keys belong to the intent.** `OperationFlow` makes its own (below); a one-off action uses `useIntentKey()` (`lib/use-intent-key.ts`): `keyFor(body)` keeps the key while the same body is retried (also across a step-up), `done()` after success. The client file never invents a key.
- **Step-up:** wrap a sensitive call in `useStepUp().run(() => call(sameBody, sameKey))` and render its `dialog`. On `401 STEP_UP_REQUIRED` it opens `StepUpDialog` and repeats the call once; closing it throws `StepUpCancelled`, which screens ignore silently.
- **Session:** `features/shell/AppShell` gates `(app)` on `GET /me` and provides `useSession()` (`me`, `signOut`). While leaving it disables its `me` query, so a deliberate sign-out lands on `/` and a lost session on `/login`. `LoginGate` waits only for the first answer and does not refetch on focus (the form must survive a trip to the SMS app).
- **Copy for API errors:** `features/errors/problem-text.ts` (one sentence: reads, KYC, banks, pockets), `features/auth/auth-problems.ts` (sign-in, passkeys; falls back to it), `features/operations/problem-messages.ts` (money flows, three parts). Never show server titles.
- **Money** arrives as integer strings of minor units: render with `formatAmount(minor, asset.decimals)` (decimals from `GET /assets`), take input with `AmountInput` (it emits the same form; `parseAmountInput` in fa-kit), compare or add for display with `lib/money.ts` (`bigint`). Totals, values, limits and `allowedActions` come from the server: show them, never derive them. A value the server does not have (`valueMinor: null`) is shown as such, not guessed. Server dates are shown with `formatJalali` (Tehran).
- **Nothing is stored in the browser** (no `localStorage`, `sessionStorage` or `indexedDB`; ESLint bans them). The only cookies are HttpOnly ones the API sets. `lib/legacy-storage.ts` only deletes what earlier builds left.

## The temporary sample (until each phase connects its screen)

`lib/store.tsx` (`DemoStoreProvider` / `useDemoStore`, mounted by `AppShell`, keyed by the customer, in memory only) with `lib/seed.ts`, `lib/types.ts`, `lib/problem.ts` and `lib/demo-amount.ts` is all `@deprecated temp`. It serves `/withdraw`, `/move`, `/convert`, `/gold`, `/pay`, `/scan`, `/gift`, `/give`, `/auto`, `/org`, `/migration`, `/assets/[id]/trade` and `/pockets/[id]/move`; `features/shell/sample-data.ts` lists them and `AppShell` puts a "this is sample data, no money moves" banner on each. **A phase that connects a screen removes its entry there and its methods from the store** (each method is tagged with the phase). Don't add anything to the store, and don't read it from an API screen. Phase 29 deletes it.

- `check(state, input)` is the sample's rules engine; it returns `{ ok: false, problem }` where `Problem` (`lib/problem.ts`) mirrors problem+json. The real rules are the backend's `policy/`.
- Real screens never link into a sample screen with a server id (the sample does not know it): a pocket's deposit and withdraw tiles are disabled until Phase 16.

## UI layer

- `src/app/` has two route groups: `(public)` (landing, `/login`) and `(app)` (everything behind sign-in, wrapped by `AppShell`). Root has `error.tsx`, `global-error.tsx`, `not-found.tsx`. Pages are thin client components; screens with logic live in `features/`.
- `components/ui/*` holds the dumb primitives (see `components/ui/README.md`: check it before writing any UI). ESLint enforces: `components/ui` imports no `features/`, store, seed or `lib/api`; `src/app/**` has no raw `<button>/<input>/<select>` and no `lib/api/client`; no hex colours in TSX under app, ui and features (add a token to `@theme`).
- **Every money operation runs through `OperationFlow` (Phase 3)**, never a hand-rolled form/review/receipt. A page (see `app/(app)/withdraw/page.tsx`) calls `useOperation()` and renders `<OperationFlow op head gate problem form invoice done />`: `form`, `invoice` and `done` are functions evaluated only in their own step; `gate` blocks before the form, `problem` blocks at review; the form's button calls `op.toReview`; the invoice's `submit: (key) => ...` is the only place that moves money. `frame` wraps the form/review; `done` may return a heading/note, a `problem`, or a `custom` result. `useOperation({ quoteSeconds })` adds a browser countdown (replaced by the quote's `expiresAt` in Phase 16).
- **Top-up (Phase 15)** is the first money flow on the API (`features/topup/`): `submit` calls `POST /topups`, hands the browser to the gateway (`safeExternalUrl`, then `leave.ts`) and answers `{ok: true, leaving: true}`, which keeps the flow busy; `comeBack` (on a restored `pageshow`) starts over. `/topup/return?id=` shows only what `GET /topups/{id}` says (polled while pending) and ignores anything else in the address. API refusals become a `Problem` in `features/operations/api-problem.ts`; the other money screens follow this when they are connected.
- **Idempotency keys in a flow come from `useOperation`, one `crypto.randomUUID()` per intent**: kept while the same request is retried, replaced on `back`/`reset`/`refreshQuote` and after success; double submits are ignored. Never `useMemo` a key, never share one between two operations.
- Theme tokens (lapis/firoozeh/ink/etc.) live in `@theme` in `globals.css`. Balance states are distinguished by texture as well as colour (`.st-*` classes). Font: `@fontsource-variable/estedad`.

## Passkeys

`features/auth/passkey.ts` runs the browser ceremonies with `@simplewebauthn/browser` behind a `PasskeyApi` port (implemented in `features/auth/api.ts`); the server makes the challenge and verifies the signature, and nothing about a passkey is kept in the browser. The login page offers passkey sign-in; settings lists, adds and removes passkeys (`Passkeys.tsx`), both behind step-up. `StepUpPurpose` and the copy in `StepUpDialog` must stay in step with the backend's `STEP_UP_PURPOSES`.

## Platform security

- `src/proxy.ts` sets a per-request nonce CSP (`frame-ancestors 'none'`, `connect-src` limited to `NEXT_PUBLIC_API_URL`). Because the nonce is per request, every page renders dynamically: the root layout awaits `connection()`. Don't add inline `<script>`/`<style>` tags, third-party origins or `unsafe-inline` for scripts; extend the CSP in `proxy.ts` instead.
- Static headers (HSTS, nosniff, Referrer-Policy, Permissions-Policy, COOP, X-Frame-Options) and `poweredByHeader: false` live in `next.config.ts`.
- `src/lib/env.ts` validates the public env vars with zod at build time (`next.config.ts` imports it). All are required, with no fallbacks; see `.env.example`. Add new `NEXT_PUBLIC_*` vars there, written out in full so Next can inline them.
- Links that come from data go through `safeHref` (same-origin relative paths) or, for a provider's hosted page, `safeExternalUrl` (https only), both in `lib/safe-href.ts`. CSV is built with `toCsv` (`lib/csv.ts`), which quotes every field and neutralizes formula prefixes.
- The session cookie is `SameSite=Strict`: in production the app and the API must be on the same site (for example `app.example.ir` and `api.example.ir`).
- The admin panel is not part of this app; it lives in the separate `admin/` app (DEVELOPMENT_PLAN.md §6).

## Tests

- `npm test`: unit and component tests next to the code (`*.test.ts(x)`); `vitest.config.mts` sets the `NEXT_PUBLIC_*` vars. `src/test/` has a fetch-level fake API (the real client, CSRF and error mapping run on top), fixtures typed from the contract, and render helpers. Failure states are simulated there, never in shipped code.
- **`e2e-app/` (Phase 12)**, `playwright.app.config.ts`: the BUILT app (`next start` on 3100) in Chromium against a running API with the fake SMS and identity providers: sign-in, empty wallet, only HttpOnly cookies kept, pocket, KYC, bank account, a paid and a cancelled top-up through the fake gateway page, step-up, passkey, CSP violations. Needs `LIVE_SMS_LOG`. About 3 minutes (it waits out the resend cooldown twice).
- **`e2e-live/` (Phase 9)**, `playwright.live.config.ts`: `features/auth/passkey.ts` alone, bundled into a page served on port 3100, with Chromium's virtual authenticator. The harness serves its page from a real socket because Chrome's local-network-access check refuses API calls from a `page.route`-fulfilled page.
- Both run without Redis against `npm run live-server -w amin-backend` (build the client with `NEXT_PUBLIC_API_URL=http://localhost:4000`); on Ubuntu `scripts/ubuntu-verify.sh` runs them against the real server (sections 10d and 10g).
