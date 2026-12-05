# CLAUDE.md (repo root)

Amin/Kif: a Persian (RTL) multi-asset wallet. Monorepo with npm workspaces: `client/` (customer app), `admin/` (staff panel), `backend/` (NestJS API + ledger), `packages/contracts` and `packages/fa-kit`. Per-package rules live in `client/CLAUDE.md`, `admin/CLAUDE.md` and `backend/CLAUDE.md`; read the one for every package you touch.

## Phase protocol

Work is split into phases in `DEVELOPMENT_PLAN.md`. **One phase per session.**

1. Read `DEVELOPMENT_PLAN.md` (the "How to use this file" note, the decisions in section 2, and the phase), this file, the `CLAUDE.md` of each package the phase touches, and `FRONTEND_AUDIT_PLAN.md`.
2. Work directly on `dev` (no per-phase branches or PRs). Commit when the phase is done, with a message starting `Phase N: <title>`; push `dev` and check CI. Never commit `.env`.
3. Finish only when the phase's "Done when" holds and `npm run typecheck && npm run lint && npm test && npm run build` pass from the root.
4. Tick the phase in the progress tracker and add a session-log row.
5. Update the relevant `CLAUDE.md` when a convention changes.
6. Hand off for Ubuntu testing (see "Where code is written and where it is tested"): after the push, end the session with the test hand-off message described there.

## Where code is written and where it is tested

- **Implementation happens on this Windows Server.** Write code, migrations, scripts and CI changes here. Assume **Docker is installed** wherever the code runs for real: Docker Compose (`backend/docker-compose.yml`: Postgres 17, Redis 7) is the supported way to run the dependencies, so features may rely on Redis, BullMQ, workers or anything else in that compose file without a Windows fallback. Add new services (for example a mail catcher or a fake PSP) to the compose file, not to the host. Never write code that only works with a Windows-only service.
- **Real testing happens on the developer's local Ubuntu machine** (Docker installed, Node from `.nvmrc`). The Windows server has no Docker and no Redis, so anything that needs them cannot be run here.
- **Run everything you can run here, and say so.** Always run `npm run typecheck && npm run lint && npm test && npm run build` (Redis-backed specs skip without `REDIS_URL_TEST`), plus any script, unit test, `npm run contracts` drift check or Postgres-only integration test that works on this machine. Report each as run-and-passed, run-and-failed, or not runnable here with the reason. Never claim something passed that you did not run.
- **Keep `scripts/ubuntu-verify.sh` current.** When a phase adds behaviour that needs Docker, Redis, a second process or a live HTTP check, add the matching checks to that script (and the compose file), so the developer can verify with one command: `bash scripts/ubuntu-verify.sh --docker --no-install`. Idempotency keys it sends must be UUID v4; the development session cookie is `kif_sid` (production `__Host-kif_sid`).
- **After the final push of each phase, finish with a test hand-off** (in the reply, and as a short row in the session log of `DEVELOPMENT_PLAN.md`):
  1. **Commit** pushed (hash) and whether CI was green.
  2. **Already verified here**: the commands you ran and their results.
  3. **To test on Ubuntu**: the exact commands (normally `git pull && bash scripts/ubuntu-verify.sh --docker --no-install`, plus any manual step the script cannot do) and what each should show.
  4. **What to send back to Claude Code**: the script's final summary (`PASS/WARN/FAIL` counts and the failure list), the contents of the log file named in each failure (`.verify-logs/<name>.log`, for example `head -40`), and any extra command output the phase asks for (for example `docker compose logs <service> --tail 50`). Never ask for `.env` contents, passwords or real phone numbers.
  5. **Known gaps**: anything that can only be judged on Ubuntu or in production (for example `Secure`/`__Host-` cookies over HTTPS).
- When Ubuntu results come back, fix failures on `dev` here, push, and send a new hand-off. The phase is complete only when the Ubuntu run is clean or every remaining failure is explained and accepted by the developer.

## Money rules (summary; details in `backend/CLAUDE.md`)

- Only `LedgerService` may change balances. Amounts are `bigint` minor units and cross every boundary as decimal strings; never `number` or floats for money.
- The server is the only authority: the client never decides prices, fees, limits, KYC or time. Every mutation carries an idempotency key.
- Ledger tables are append-only; correct mistakes with reversing postings. Migrations are forward-only: never edit an applied one.
- The security rules in `FRONTEND_AUDIT_PLAN.md` (no auth/money logic or sensitive data in the browser) apply to every front-end.

## Workspace map

```
client/              customer app (port 3100), workspace name "kif"
admin/               staff panel (port 3200), workspace name "amin-admin"; talks only to the admin API listener (4001)
backend/             API (public port 4000, admin port 4001), workspace name "amin-backend"
packages/contracts/  generated OpenAPI docs + types (`npm run contracts`; commit the output, CI checks drift)
packages/fa-kit/     Persian formatting (digits, amounts and amount input as minor-unit strings, Jalali dates, masks, bidi) + theme.css tokens; used by admin, formatting also by client
```

Run a script in one workspace with `npm run <script> -w <name>`. Dependencies are pinned to exact versions (`.npmrc` has `save-exact=true`); Renovate proposes upgrades. There is a single root `package-lock.json`; never create per-workspace lockfiles.

## Windows / tooling gotchas

- The shell may not have Node on PATH. It is installed at `C:\Program Files\nodejs`; in PowerShell run `$env:Path += ";C:\Program Files\nodejs"`.
- `tsc`, `jest`, `next build` write progress to stderr, which PowerShell reports as an error. Run commands as `cmd /c "npm run <x> 2>&1"` and judge by the printed summary, not the exit banner.
- Postgres runs natively on this server (no Docker here). Redis is not installed here: Redis-dependent code, the BullMQ spike (`npm run spike:bullmq -w amin-backend`) and the live-server checks run on the developer's Ubuntu machine with Docker (see "Where code is written and where it is tested"), and production is Linux. Integration tests wipe `DATABASE_URL_TEST` (must end in `_test`).
- Lint rules that the legacy client code violates are set to `warn` in `client/eslint.config.mjs` (`legacyWarn`); promote them to `error` as the code is rewritten. Don't add new violations.
- Prettier covers code, JSON, CSS and YAML but not Markdown. Run `npm run format` before committing.
- A bash is available as `C:\src\git\usr\bin\sh.exe` (run `set +o posix`; it has no `sleep` or `shuf`). Use it to syntax-check `scripts/ubuntu-verify.sh` (`sh.exe -n`) and, for new HTTP checks, to try their section against `npm run live-server -w amin-backend` before handing off.
