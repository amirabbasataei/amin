# CLAUDE.md (repo root)

Amin/Kif: a Persian (RTL) multi-asset wallet. Monorepo with npm workspaces: `client/` (customer app), `backend/` (NestJS API + ledger), `packages/contracts` and `packages/fa-kit` (placeholders), and later `admin/`. Per-package rules live in `client/CLAUDE.md` and `backend/CLAUDE.md`; read the one for every package you touch.

## Phase protocol

Work is split into phases in `DEVELOPMENT_PLAN.md`. **One phase per session.**

1. Read `DEVELOPMENT_PLAN.md` (the "How to use this file" note, the decisions in section 2, and the phase), this file, the `CLAUDE.md` of each package the phase touches, and `FRONTEND_AUDIT_PLAN.md`.
2. Work directly on `dev` (no per-phase branches or PRs). Commit when the phase is done, with a message starting `Phase N: <title>`; push `dev` and check CI. Never commit `.env`.
3. Finish only when the phase's "Done when" holds and `npm run typecheck && npm run lint && npm test && npm run build` pass from the root.
4. Tick the phase in the progress tracker and add a session-log row.
5. Update the relevant `CLAUDE.md` when a convention changes.

## Money rules (summary; details in `backend/CLAUDE.md`)

- Only `LedgerService` may change balances. Amounts are `bigint` minor units and cross every boundary as decimal strings; never `number` or floats for money.
- The server is the only authority: the client never decides prices, fees, limits, KYC or time. Every mutation carries an idempotency key.
- Ledger tables are append-only; correct mistakes with reversing postings. Migrations are forward-only: never edit an applied one.
- The security rules in `FRONTEND_AUDIT_PLAN.md` (no auth/money logic or sensitive data in the browser) apply to every front-end.

## Workspace map

```
client/              customer app (port 3100), workspace name "kif"
backend/             API (port 4000), workspace name "amin-backend"
packages/contracts/  generated OpenAPI docs + types (`npm run contracts`; commit the output, CI checks drift)
packages/fa-kit/     Persian formatting / theme tokens shared by client and admin (Phase 2/8)
```

Run a script in one workspace with `npm run <script> -w <name>`. Dependencies are pinned to exact versions (`.npmrc` has `save-exact=true`); Renovate proposes upgrades. There is a single root `package-lock.json`; never create per-workspace lockfiles.

## Windows / tooling gotchas

- The shell may not have Node on PATH. It is installed at `C:\Program Files\nodejs`; in PowerShell run `$env:Path += ";C:\Program Files\nodejs"`.
- `tsc`, `jest`, `next build` write progress to stderr, which PowerShell reports as an error. Run commands as `cmd /c "npm run <x> 2>&1"` and judge by the printed summary, not the exit banner.
- Postgres runs natively (no Docker). Redis is not installed on this Windows server and isn't needed until Phase 4; Redis-dependent code and the BullMQ spike (`npm run spike:bullmq -w amin-backend`) are run on the developer's Ubuntu machine, and production is Linux. Integration tests wipe `DATABASE_URL_TEST` (must end in `_test`).
- Lint rules that the legacy client code violates are set to `warn` in `client/eslint.config.mjs` (`legacyWarn`); promote them to `error` as the code is rewritten. Don't add new violations.
- Prettier covers code, JSON, CSS and YAML but not Markdown. Run `npm run format` before committing.
