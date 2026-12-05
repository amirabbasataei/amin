# CLAUDE.md (admin)

The staff panel (پنل مدیریت) of Amin/Kif: a **separate Next.js 16 app** (port 3200, workspace name `amin-admin`), Persian and RTL, with its own origin, cookies and API listener. The design is in `../DEVELOPMENT_PLAN.md` section 6 (roles in 6.3, screens in 6.4, UI kit in 6.5); the staff API is the admin app of the backend (`../backend/CLAUDE.md`, "Staff identity"). Read `../FRONTEND_AUDIT_PLAN.md` too: its rules apply here.

## Commands

```
npm run dev          # next dev -p 3200
npm run build        # next build (needs the two NEXT_PUBLIC_* vars: copy .env.example to .env.local)
npm run start        # next start -p 3200
npm run typecheck && npm run lint && npm test      # vitest (jsdom + Testing Library + axe-core)
npm run test:e2e     # Playwright (Chromium + Firefox) against `next start`; build first
```

Run the full gate from the repo root. The browsers for Playwright are installed once with `npx playwright install chromium firefox` (`--with-deps` on Linux CI). `next build` re-adds `allowJs: true` to `tsconfig.json` on its own (Next requires it); leave it.

## No logic in the browser

- **The browser decides nothing.** No permission, role rule, limit, price or "is this allowed" logic: show what the API says. A screen may hide a button or a nav item because `GET /admin/me` lacks a permission (`features/auth/hooks.ts` `can`, `lib/nav.ts` `visibleNav`), but that is courtesy only; the server enforces every route and a hidden screen is still reachable by URL and answers 403. Never copy the role matrix into the app.
- **Permissions come from `GET /admin/me`**, read live on the server on every request. Add a nav entry to `NAV_ITEMS` (with its `permission`) in the phase that builds the screen.
- **Nothing sensitive is stored in the browser.** The session is an HttpOnly cookie the page cannot see; the CSRF token lives in memory only (`lib/api/client.ts`); passwords, TOTP secrets and recovery codes live in component state until the screen is left. ESLint bans `localStorage`/`sessionStorage` (UI preferences such as column widths may use them in a dedicated module with a lint exception) and `Math.random`.
- **Money and dates arrive as server strings.** Amounts are decimal strings of minor units: render with `<Money minor decimals unit />` (`@amin/fa-kit` `formatAmount`), never `Number`/`parseFloat`. Dates are UTC instants rendered with `<JalaliDate>` in Tehran time. No fee, rate or balance math here.
- **Personal data arrives masked from the API**; show it as sent (`faDigits`) inside `<MaskedValue>`. A reveal is a permissioned, audited server call with a reason, never a client toggle: pass `onReveal` only when the member holds `users.pii.reveal`. A revealed value stays in that component's state: fetch it with a plain call (`features/users/hooks.ts` `useReveal`), **never** through `useQuery`/`useMutation`, whose caches would keep it. (The fa-kit `mask*` helpers are for values the browser already legitimately holds.)
- **Personal data never goes in an address.** The customer search term lives in memory (`features/users/search-context.tsx`), not in the URL; filters, tabs, cursors, ids and transaction references do go in the URL.

## API access (`src/lib/api/`)

- **Only `lib/api/client.ts` talks to the network** (`openapi-fetch` over the generated `@amin/contracts` types). Pages in `src/app/**` may not import it (ESLint); they render a feature component, and features call the API through hooks (`features/*/hooks.ts`, TanStack Query). A new endpoint = a hook in its feature, typed from the contract; run `npm run contracts` at the root after backend changes.
- The client sends cookies (`credentials: "include"`), adds `X-CSRF-Token` to every non-GET (fetched from `GET /admin/csrf`, replaced by the `csrfToken` that login / totp / enroll-confirm return, dropped after a 401), applies a 15 s timeout and **never retries a failed POST**. Call sites spread `CSRF_PLACEHOLDER` into `params.header` only to satisfy the generated types; the middleware sets the real value.
- **Idempotency:** mutations (`PATCH`/`PUT`, and the `DELETE`/`POST` ones of users and cases) need an `Idempotency-Key`: a UUID v4 per user intent (`lib/idempotency.ts`), created when the dialog opens, kept while the same request is retried (also across a re-auth), replaced after success or on close. Routes that carry a password (create staff, password change, resets) take none and the API stores nothing from them.
- **Errors:** every failure is an `ApiError` (`code`, `params`, `requestId`, `status`; `NETWORK`/`TIMEOUT`/`UNKNOWN` come from the browser). `copy/problem-messages.ts` is the only place a code becomes text: add the code there with its Persian sentence (a test lists the codes the screens can meet). Show `requestId` with a copy button (`ErrorState` / `QueryErrorState`); never show server titles (English) or raw error messages.
- **Lost session:** a 401 `UNAUTHENTICATED` or `TOTP_REQUIRED` calls the handler registered by `AppShell` (clears the query cache, goes to `/login?ended=1` or `/login/totp`). A wrong password or code (`INVALID_CREDENTIALS`, `TOTP_INVALID`) is a form error, not a redirect. After a deliberate logout `AppShell` stops asking `GET /admin/me` (otherwise the cleared cache would refetch and show "session ended").
- **No polling.** Every request renews the 15-minute idle timer, so a timer would keep an abandoned session alive. Queries refetch on window focus only.
- **Re-auth:** sensitive routes answer `REAUTH_REQUIRED` until a fresh authenticator code opens a 5-minute window. Wrap such calls in `useWithReauth()` (`features/auth/Reauth.tsx`): it asks for the code in a dialog, then repeats the call once.
- The admin API origin is `NEXT_PUBLIC_ADMIN_API_URL`; it is also the only `connect-src` the CSP allows. `NEXT_PUBLIC_ENVIRONMENT` (`development|staging|production`) drives the banner (محیط توسعه / آزمایشی amber / عملیاتی red) and is set per build.

## Language, RTL and copy

- `<html lang="fa" dir="rtl">`. Use logical Tailwind utilities (`ms`/`me`, `ps`/`pe`, `start`/`end`, `border-s`, `text-start`), never `left`/`right`. The sidebar is the start (right) side.
- **All copy is formal administrative Persian** (D12; the customer app is informal) and lives in `src/copy/fa.ts` (`t`) plus `problem-messages.ts`. Components do not hold literal sentences. Numbers go through `@amin/fa-kit` (`faDigits`, `formatAmount`), not `toLocaleString`.
- Identifiers (logins, e-mail addresses, IBANs, references, codes) are LTR text inside Persian sentences: wrap them in `<Ltr>` and give their inputs `dir="ltr"`.
- Colours come from tokens (`packages/fa-kit/theme.css`, `src/app/globals.css`); hex literals are banned in TSX. Status is never colour alone (`StatusPill` has a glyph).

## Structure and boundaries

```
src/app/(public)/   login, login/totp, enroll (centred card, no nav)
src/app/(app)/      everything behind a verified session, wrapped by features/shell/AppShell
src/components/ui/  dumb primitives (Button, Field, Dialog on native <dialog>, Tabs, DataTable, StatusPill, Money, JalaliDate, Ltr, MaskedValue, ErrorState, Toast, QrCode, ...). No features/ or API imports
src/features/       auth, shell, users, transactions, disputes, staff, me, dashboard, errors: components with data
src/lib/            api/ (client, problem, types), env, nav, idempotency
src/copy/           fa.ts, problem-messages.ts
src/test/           fake-api (fetch-level fake for vitest), axe helper, render helper
e2e/                Playwright specs with page.route fixtures (never shipped)
```

ESLint enforces: no raw `<button>/<input>/<select>/<textarea>` in `src/app/**`; `components/ui` imports no `features/` or API; no `lib/api/client` import from pages; no hex colours; no browser storage or `Math.random`. Check `components/ui` before writing a new component. A screen is a page (thin) plus a feature component; the page reads `params`/`searchParams` (`lib/params.ts`) and passes them down. Server-paged lists keep the cursor and filters in the URL (`Pager`, `withParams`) over the plain `DataTable`; TanStack Table has not been added, because no list needs client-side column state or sorting yet. Actions that need a reason use `ReasonDialog`.

## Security (Phase 8)

- `src/proxy.ts`: per-request nonce CSP, `frame-ancestors 'none'`, `connect-src 'self'` + the admin API origin, no third-party origins (the authenticator QR is drawn locally from the `otpauth://` URI with `qrcode`; the secret never goes to an image service). Because the nonce is per request every page is dynamic (root layout awaits `connection()`). Do not add inline scripts, `unsafe-inline` for scripts or third-party hosts.
- `next.config.ts`: HSTS, nosniff, `Referrer-Policy: no-referrer`, Permissions-Policy (no camera, microphone, WebAuthn yet), COOP, `X-Frame-Options: DENY`, `X-Robots-Tag: noindex`, `Cache-Control: no-store` on everything except hashed static assets.
- `src/lib/env.ts` validates the public env at build time (no fallbacks; plain http only for localhost).

## Tests

- `npm test`: unit and component tests (vitest + jsdom). `src/test/fake-api.ts` fakes `fetch` per test (the real client, CSRF and error mapping run); `expectNoAxeViolations` runs axe-core on WCAG 2.x A/AA (colour contrast is off in jsdom).
- `npm run test:e2e`: Playwright in Chromium and Firefox against a production build with the API faked by `page.route` (`e2e/fake-api.ts`; customer, transaction and case fixtures are shared with vitest in `src/test/fixtures.ts`): sign-in with TOTP, first-login enrolment, navigation by permission, creating a user, finding a customer, a reveal, a transaction, cases, RTL layout facts, and axe **with** colour contrast. Screenshots are attached to the run for eyeballing RTL. The live API is exercised by `scripts/ubuntu-verify.sh` (section 10c `e2e-live/live.spec.ts`, section 10h `e2e-live/support.spec.ts`).
