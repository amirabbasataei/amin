# Amin (Kif)

Persian (RTL) multi-asset wallet. npm-workspaces monorepo.

| Workspace | What | Port |
|---|---|---|
| `client/` | Customer app (Next.js 16, React 19, Tailwind v4) | 3100 |
| `backend/` | API (NestJS 11 on Fastify, Postgres 17, double-entry ledger) | 4000 |
| `packages/contracts` | Generated OpenAPI documents and types (placeholder until Phase 4) | |
| `packages/fa-kit` | Shared Persian formatting and theme (placeholder until Phase 2/8) | |

The roadmap is [`DEVELOPMENT_PLAN.md`](DEVELOPMENT_PLAN.md); the client inventory is [`FRONTEND_AUDIT_PLAN.md`](FRONTEND_AUDIT_PLAN.md). Contributor and agent rules are in [`CLAUDE.md`](CLAUDE.md).

## Prerequisites

- **Node.js 24 or newer** (`.nvmrc` pins the version CI and the team use; currently 26). Check with `node -v`.
  - Windows: install from <https://nodejs.org> (or `nvm-windows`, then `nvm install <version from .nvmrc>`). If `node` isn't found in an existing terminal, open a new one; the installer adds `C:\Program Files\nodejs` to PATH.
- **Postgres 17** with two databases, `amin` and `amin_test`. Integration tests wipe `amin_test`.
- **Redis 7-compatible server** on `localhost:6379`. On Linux/macOS use Redis (`apt install redis-server`) or `docker compose up -d` in `backend/`. Production is Linux, so Memurai (D5) is not used; it is not needed on Windows until Phase 4.

## Setup

```
npm install                                  # one lockfile at the repo root
cp backend/.env.example backend/.env         # then edit; never commit .env
npm run migrate -w amin-backend
```

## Commands (run from the repo root)

```
npm run typecheck      # tsc in every workspace
npm run lint           # eslint in every workspace
npm test               # jest (backend); client tests arrive in a later phase
npm run build          # nest build + next build
npm run format         # prettier --write (format:check to verify)
npm run dev -w kif     # client on http://localhost:3100
npm run start:dev -w amin-backend   # API on http://localhost:4000/health
```

On Windows PowerShell, `tsc`/`jest` write progress to stderr, which PowerShell reports as a failure. Run them as `cmd /c "npm run <x> 2>&1"` and judge by the summary.

CI (`.github/workflows/ci.yml`) runs format check, typecheck, lint, test and build with Postgres 17 and Redis 7 service containers, plus gitleaks, `npm audit --omit=dev` and a jscpd duplication report (warning only for now).
