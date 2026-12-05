#!/usr/bin/env bash
# Ubuntu bootstrap + verification for Amin/Kif, phases 0-13 and 15.
#
#   bash scripts/ubuntu-verify.sh            # everything
#   bash scripts/ubuntu-verify.sh --no-install   # skip apt/nvm installs, only configure and test
#   bash scripts/ubuntu-verify.sh --quick        # skip the 3x repeat and TZ runs
#   bash scripts/ubuntu-verify.sh --docker       # Postgres 17 + Redis 7 in Docker (backend/docker-compose.yml)
#                                                # instead of apt; Node and the app still run on the host
#
# Safe to re-run. It never touches a database other than `amin` and `amin_test` on the local server.
# It needs sudo for apt and for creating the Postgres user and databases.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

INSTALL=1; QUICK=0; DOCKER=0
for a in "$@"; do
  case "$a" in
    --no-install) INSTALL=0 ;;
    --quick) QUICK=1 ;;
    --docker) DOCKER=1 ;;
    *) echo "unknown option: $a"; exit 2 ;;
  esac
done

# Local-only development credentials. Change them with env vars if you like.
PG_OWNER="${PG_OWNER:-amin}"
PG_OWNER_PASS="${PG_OWNER_PASS:-amin}"
PG_APP_PASS="${PG_APP_PASS:-amin_app_dev}"
DB_NAME="amin"; DB_TEST="amin_test"
PG_HOST=localhost; PG_PORT=5432
REDIS_URL="${REDIS_URL:-redis://localhost:6379}"
LOG_DIR="$ROOT/.verify-logs"; mkdir -p "$LOG_DIR"

PASS=(); FAIL=(); WARN=()
c_ok=$'\e[32m'; c_bad=$'\e[31m'; c_warn=$'\e[33m'; c_dim=$'\e[2m'; c_off=$'\e[0m'
step() { echo; echo "${c_dim}==>${c_off} $*"; }
ok()   { PASS+=("$1"); echo "  ${c_ok}PASS${c_off} $1"; }
bad()  { FAIL+=("$1"); echo "  ${c_bad}FAIL${c_off} $1"; }
warn() { WARN+=("$1"); echo "  ${c_warn}WARN${c_off} $1"; }
# check "name" cmd...   (output goes to the log; the name is reported)
check() {
  local name="$1"; shift
  local log="$LOG_DIR/$(echo "$name" | tr -c 'A-Za-z0-9' '_').log"
  if "$@" >"$log" 2>&1; then ok "$name"; else bad "$name  (see ${log#$ROOT/})"; return 1; fi
}
have() { command -v "$1" >/dev/null 2>&1; }
SUDO=""; [ "$(id -u)" -ne 0 ] && SUDO="sudo"
DC="docker compose -f $ROOT/backend/docker-compose.yml"
if [ $DOCKER -eq 1 ]; then
  # Inside the container the compose user "amin" is the superuser; nothing needs installing on the host.
  psql_super() { $DC exec -T postgres psql -U "$PG_OWNER" -d postgres -v ON_ERROR_STOP=1 -qtAX "$@"; }
  psql_as()    { local u="$1" p="$2" d="$3"; shift 3; $DC exec -T -e PGPASSWORD="$p" postgres psql -h 127.0.0.1 -U "$u" -d "$d" -qtAX -v ON_ERROR_STOP=1 "$@"; }
  rcli()       { $DC exec -T redis redis-cli "$@"; }
else
  psql_super() { (cd /tmp && sudo -u postgres psql -v ON_ERROR_STOP=1 -qtAX "$@"); }
  psql_as()    { local u="$1" p="$2" d="$3"; shift 3; PGPASSWORD="$p" psql -h "$PG_HOST" -U "$u" -d "$d" -qtAX -v ON_ERROR_STOP=1 "$@"; }
  rcli()       { redis-cli -u "$REDIS_URL" "$@"; }
fi

# ---------------------------------------------------------------- 1. requirements
step "1. Requirements"
if [ -r /etc/os-release ]; then . /etc/os-release; echo "  OS: ${PRETTY_NAME:-unknown}"; [ "${ID:-}" = ubuntu ] || warn "not Ubuntu (${ID:-?}); apt steps may not work"; fi
[ "$(uname -m)" = x86_64 ] || [ "$(uname -m)" = aarch64 ] || warn "unusual CPU $(uname -m)"
have sudo || [ "$(id -u)" -eq 0 ] || { bad "sudo not available"; }
for t in git curl; do
  if have $t; then ok "$t present"; elif [ $INSTALL -eq 1 ]; then $SUDO apt-get install -y $t >/dev/null 2>&1 && ok "$t installed" || bad "$t missing"; else bad "$t missing"; fi
done
REQ_NODE="$(tr -d 'v \r\n' < .nvmrc)"; REQ_MAJOR="${REQ_NODE%%.*}"
echo "  required Node major (.nvmrc): $REQ_MAJOR"

# ---------------------------------------------------------------- 2. install
if [ $INSTALL -eq 1 ]; then
  step "2. Install packages (apt, nvm)"
  $SUDO apt-get update -y >/dev/null 2>&1
  $SUDO apt-get install -y build-essential ca-certificates gnupg lsb-release >/dev/null 2>&1 \
    && ok "build tools" || bad "apt install of build tools failed"
  [ $DOCKER -eq 0 ] && { $SUDO apt-get install -y redis-server >/dev/null 2>&1 && ok "redis-server" || bad "redis-server install failed"; }

  if [ $DOCKER -eq 1 ]; then
    if ! have docker; then
      $SUDO apt-get install -y docker.io docker-compose-v2 >/dev/null 2>&1 || $SUDO apt-get install -y docker.io docker-compose-plugin >/dev/null 2>&1
      $SUDO systemctl enable --now docker >/dev/null 2>&1
    fi
    have docker && ok "docker present" || bad "docker could not be installed (see https://docs.docker.com/engine/install/ubuntu/)"
  # Postgres 17 (the version CI uses). Older Ubuntu releases need the PGDG repository.
  elif ! have psql || ! $SUDO -u postgres psql -tAc "select 1" >/dev/null 2>&1; then
    if ! apt-cache policy postgresql-17 2>/dev/null | grep -q 'Candidate: [0-9]'; then
      echo "  adding PGDG apt repository for PostgreSQL 17"
      $SUDO install -d /usr/share/postgresql-common/pgdg
      curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | $SUDO tee /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc >/dev/null
      echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" | $SUDO tee /etc/apt/sources.list.d/pgdg.list >/dev/null
      $SUDO apt-get update -y >/dev/null 2>&1
    fi
    $SUDO apt-get install -y postgresql-17 postgresql-client-17 >/dev/null 2>&1 \
      && ok "postgresql-17 installed" || bad "postgresql-17 install failed"
  else
    ok "postgresql already installed"
  fi
  if [ $DOCKER -eq 0 ]; then
    $SUDO systemctl enable --now postgresql >/dev/null 2>&1 || $SUDO service postgresql start >/dev/null 2>&1
    $SUDO systemctl enable --now redis-server >/dev/null 2>&1 || $SUDO service redis-server start >/dev/null 2>&1
  fi

  # Node via nvm when the required major isn't active.
  cur="$(node -v 2>/dev/null | sed 's/^v//; s/\..*//')"
  if [ "${cur:-0}" != "$REQ_MAJOR" ]; then
    export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
    [ -s "$NVM_DIR/nvm.sh" ] || curl -fsSo- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash >/dev/null 2>&1
    # shellcheck disable=SC1091
    . "$NVM_DIR/nvm.sh" 2>/dev/null
    nvm install "$REQ_MAJOR" >/dev/null 2>&1 && nvm use "$REQ_MAJOR" >/dev/null 2>&1
  fi
else
  step "2. Install skipped (--no-install)"
  [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ] && . "${NVM_DIR:-$HOME/.nvm}/nvm.sh" && nvm use "$REQ_MAJOR" >/dev/null 2>&1
fi

step "2b. Verify toolchain"
node_major="$(node -v 2>/dev/null | sed 's/^v//; s/\..*//')"
[ "${node_major:-0}" -ge 24 ] && [ "${node_major:-0}" = "$REQ_MAJOR" ] && ok "node $(node -v)" || bad "node major is '${node_major:-none}', need $REQ_MAJOR (>=24)"
have npm && ok "npm $(npm -v)" || bad "npm missing"
if [ $DOCKER -eq 1 ]; then
  have docker || bad "docker missing"
  DOCKER_CMD=""; docker info >/dev/null 2>&1 || { docker info 2>&1 | grep -qi 'permission denied' && warn "docker needs sudo or the docker group: run 'sudo usermod -aG docker \$USER', log in again, and re-run"; }
  docker compose version >/dev/null 2>&1 && ok "docker compose available" || bad "docker compose plugin missing"
  [ ${#FAIL[@]} -gt 0 ] && { printf ' - %s\n' "${FAIL[@]}"; exit 1; }
  step "2c. Start containers (postgres:17, redis:7)"
  check "docker compose up" $DC up -d
  for _ in $(seq 1 40); do $DC exec -T postgres pg_isready -U "$PG_OWNER" >/dev/null 2>&1 && break; sleep 1; done
  check "postgres container accepts connections" $DC exec -T postgres pg_isready -U "$PG_OWNER"
  # What the host app sees on localhost:6379 must be the container (7.x), not an apt redis-server.
  hostver="$( { exec 3<>/dev/tcp/127.0.0.1/6379 && printf 'INFO server\r\nQUIT\r\n' >&3 && timeout 3 cat <&3 | tr -d '\r' | sed -n 's/^redis_version:\([0-9]*\)\..*/\1/p'; } 2>/dev/null)"
  [ "${hostver:-0}" -ge 7 ] && ok "localhost:6379 serves Redis $hostver" || bad "localhost:6379 serves Redis ${hostver:-?}, not the container: run 'sudo systemctl disable --now redis-server' and re-run"
  check "redis container answers PING" bash -c "[ \"\$($DC exec -T redis redis-cli ping | tr -d '\r')\" = PONG ]"
else
  pgv="$(psql --version 2>/dev/null | grep -o '[0-9]\+' | head -1)"
  [ "${pgv:-0}" -ge 17 ] && ok "psql $pgv" || warn "psql major is '${pgv:-none}' (CI uses 17)"
  check "postgres server accepts connections" pg_isready -h "$PG_HOST" -p "$PG_PORT"
  have redis-cli && check "redis answers PING" bash -c "[ \"\$(redis-cli -u '$REDIS_URL' ping)\" = PONG ]" || bad "redis-cli missing"
fi
rv="$(rcli info server 2>/dev/null | sed -n 's/^redis_version:\([0-9]*\).*/\1/p')"
[ "${rv:-0}" -ge 7 ] && ok "redis major $rv" || warn "redis major '${rv:-?}' (need >=7 for BullMQ)"
if [ ${#FAIL[@]} -gt 0 ]; then echo; echo "${c_bad}Requirements failed; fix them before continuing.${c_off}"; printf ' - %s\n' "${FAIL[@]}"; exit 1; fi

# ---------------------------------------------------------------- 3. database + users
step "3. Database, owner user and app role"
if psql_super -c "select 1" >/dev/null 2>&1; then
  psql_super <<SQL >"$LOG_DIR/db_setup.log" 2>&1 && ok "owner '$PG_OWNER' and databases ready" || bad "db setup failed (see .verify-logs/db_setup.log)"
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='$PG_OWNER') THEN
    CREATE ROLE $PG_OWNER LOGIN PASSWORD '$PG_OWNER_PASS' CREATEDB CREATEROLE;
  ELSE
    ALTER ROLE $PG_OWNER LOGIN PASSWORD '$PG_OWNER_PASS' CREATEDB CREATEROLE;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='amin_app') THEN
    CREATE ROLE amin_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
END \$\$;
SQL
  for d in "$DB_NAME" "$DB_TEST"; do
    [ "$(psql_super -c "select 1 from pg_database where datname='$d'")" = 1 ] || psql_super -c "CREATE DATABASE $d OWNER $PG_OWNER" >/dev/null
  done
else
  bad "cannot run psql as the postgres OS user"
fi

# ---------------------------------------------------------------- 4. .env
step "4. backend/.env"
ENVF="backend/.env"
[ -f "$ENVF" ] || { cp backend/.env.example "$ENVF"; echo "  created from .env.example"; }
setenv() { # setenv KEY VALUE
  if grep -qE "^#? *$1=" "$ENVF"; then sed -i -E "s|^#? *$1=.*|$1=$2|" "$ENVF"; else echo "$1=$2" >> "$ENVF"; fi
}
secret="$(grep -E '^COOKIE_SECRET=' "$ENVF" | cut -d= -f2-)"
if [ -z "$secret" ] || [[ "$secret" == change-me* ]]; then secret="$(openssl rand -hex 32 2>/dev/null || head -c 48 /dev/urandom | base64 | tr -d '=+/\n')"; fi
enc="$(grep -E '^ENCRYPTION_KEY=' "$ENVF" | cut -d= -f2-)"
if [ -z "$enc" ] || [[ "$enc" == change-me* ]]; then enc="$(openssl rand -hex 32 2>/dev/null || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"; fi
setenv ENCRYPTION_KEY "$enc"
setenv DATABASE_URL "postgres://$PG_OWNER:$PG_OWNER_PASS@$PG_HOST:$PG_PORT/$DB_NAME"
setenv DATABASE_URL_TEST "postgres://$PG_OWNER:$PG_OWNER_PASS@$PG_HOST:$PG_PORT/$DB_TEST"
setenv REDIS_URL "$REDIS_URL"
setenv REDIS_URL_TEST "$REDIS_URL"
setenv COOKIE_SECRET "$secret"
setenv SMS_PROVIDER fake
# Phase 10: the fake identity/KYC/bank providers, a webhook secret the script can send, and a fast poller so a
# pending level-2 case is decided within a few seconds (the fake approves a case 2 s after it opens).
setenv KYC_PROVIDER fake
setenv KYC_WEBHOOK_SECRET verify-webhook-secret-0123456789
setenv KYC_POLL_MS 1000
ok ".env configured (SMS_PROVIDER=fake, KYC_PROVIDER=fake, tests use $DB_TEST)"
# The backend scripts read their settings from the environment, so export the file. The root checks below
# run through NOENV so NODE_ENV/PORT do not leak into the client build or Jest.
set -a; . "$ENVF"; set +a
# Phase 15: this run always uses the fake gateway, whatever .env says, and never edits your gateway settings there
# (you may keep a real Zarinpal merchant id in .env; no process started here receives it).
export PSP_PROVIDER=fake TOPUP_POLL_MS=1000
unset ZARINPAL_MERCHANT_ID ZARINPAL_SANDBOX PSP_CALLBACK_BASE_URL
NOENV="env -u NODE_ENV -u PORT"
APP_URL="postgres://amin_app:$PG_APP_PASS@$PG_HOST:$PG_PORT/$DB_NAME"

# ---------------------------------------------------------------- 5. install deps + migrate + seed
step "5. Dependencies, migrations, seed"
check "npm ci" npm ci
check "migrate (first run)" npm run migrate -w amin-backend
check "migrate (second run is a no-op)" npm run migrate -w amin-backend
psql_super -c "ALTER ROLE amin_app LOGIN PASSWORD '$PG_APP_PASS'" >/dev/null 2>&1 \
  && check "grant:app-role" npm run grant:app-role -w amin-backend || bad "could not enable amin_app login"
count_users() { psql_as "$PG_OWNER" "$PG_OWNER_PASS" "$DB_NAME" -c 'select count(*) from users' 2>/dev/null; }
users_before="$(count_users)"   # a re-run already has the user created by the previous login test
check "seed:reference (first run)" npm run seed:reference -w amin-backend
check "seed:reference (second run, idempotent)" npm run seed:reference -w amin-backend
users="$(count_users)"
[ -n "$users" ] && [ "$users" = "$users_before" ] && ok "seed created no users ($users before and after)" || bad "seed changed the users table: $users_before -> $users"

# ---------------------------------------------------------------- 6. DB role/append-only checks
step "6. Append-only and role privileges (connected as amin_app)"
appsql() { psql_as amin_app "$PG_APP_PASS" "$DB_NAME" -c "$1"; }
ownersql() { psql_as "$PG_OWNER" "$PG_OWNER_PASS" "$DB_NAME" -c "$1"; }
check "amin_app can SELECT ledger_entries" appsql "select count(*) from ledger_entries"
! appsql "update ledger_entries set amount=amount" >/dev/null 2>&1 && ok "amin_app cannot UPDATE ledger_entries" || bad "amin_app CAN update ledger_entries"
! appsql "delete from ledger_entries" >/dev/null 2>&1 && ok "amin_app cannot DELETE ledger_entries" || bad "amin_app CAN delete ledger_entries"
! appsql "update audit_log set seq=seq" >/dev/null 2>&1 && ok "amin_app cannot UPDATE audit_log" || bad "amin_app CAN update audit_log"
! appsql "delete from audit_log" >/dev/null 2>&1 && ok "amin_app cannot DELETE audit_log" || bad "amin_app CAN delete audit_log"
check "amin_app can SELECT staff_users" appsql "select count(*) from staff_users"
! appsql "delete from staff_users" >/dev/null 2>&1 && ok "amin_app cannot DELETE staff_users" || bad "amin_app CAN delete staff_users"
! appsql "update staff_roles set name_en = name_en" >/dev/null 2>&1 && ok "amin_app cannot UPDATE staff_roles (the matrix is a migration)" || bad "amin_app CAN update staff_roles"
! appsql "insert into staff_role_permissions (role_id, permission) values ('support', 'staff.manage')" >/dev/null 2>&1 && ok "amin_app cannot grant permissions to a role" || bad "amin_app CAN insert staff_role_permissions"
! appsql "delete from staff_sessions" >/dev/null 2>&1 && ok "amin_app cannot DELETE staff_sessions" || bad "amin_app CAN delete staff_sessions"
! appsql "drop table ledger_entries" >/dev/null 2>&1 && ok "amin_app cannot DROP tables" || bad "amin_app CAN drop tables"
check "amin_app can SELECT passkeys" appsql "select count(*) from passkeys"
! appsql "delete from passkeys" >/dev/null 2>&1 && ok "amin_app cannot DELETE passkeys (a passkey is revoked, never deleted)" || bad "amin_app CAN delete passkeys"
! appsql "update passkeys set public_key = public_key" >/dev/null 2>&1 && ok "amin_app cannot rewrite a passkey's public key" || bad "amin_app CAN update passkeys.public_key"
! appsql "update passkeys set credential_id = credential_id" >/dev/null 2>&1 && ok "amin_app cannot rewrite a passkey's credential id" || bad "amin_app CAN update passkeys.credential_id"
! appsql "update passkeys set user_id = user_id" >/dev/null 2>&1 && ok "amin_app cannot move a passkey to another user" || bad "amin_app CAN update passkeys.user_id"
# Phase 10: KYC cases and bank accounts are never deleted, and the facts they record never change
check "amin_app can SELECT kyc_cases" appsql "select count(*) from kyc_cases"
! appsql "delete from kyc_cases" >/dev/null 2>&1 && ok "amin_app cannot DELETE kyc_cases" || bad "amin_app CAN delete kyc_cases"
! appsql "update kyc_cases set level = level" >/dev/null 2>&1 && ok "amin_app cannot change the level of a KYC case" || bad "amin_app CAN update kyc_cases.level"
! appsql "update kyc_cases set user_id = user_id" >/dev/null 2>&1 && ok "amin_app cannot move a KYC case to another user" || bad "amin_app CAN update kyc_cases.user_id"
check "amin_app can UPDATE kyc_cases.status (a decision)" appsql "update kyc_cases set status = status where false"
check "amin_app can SELECT bank_accounts" appsql "select count(*) from bank_accounts"
! appsql "delete from bank_accounts" >/dev/null 2>&1 && ok "amin_app cannot DELETE bank_accounts (removal sets deleted_at)" || bad "amin_app CAN delete bank_accounts"
! appsql "update bank_accounts set iban = iban" >/dev/null 2>&1 && ok "amin_app cannot rewrite an IBAN" || bad "amin_app CAN update bank_accounts.iban"
! appsql "update bank_accounts set user_id = user_id" >/dev/null 2>&1 && ok "amin_app cannot move a bank account to another user" || bad "amin_app CAN update bank_accounts.user_id"
! appsql "update bank_accounts set match_status = match_status" >/dev/null 2>&1 && ok "amin_app cannot change a bank account's verification result" || bad "amin_app CAN update bank_accounts.match_status"
check "amin_app can UPDATE bank_accounts.deleted_at" appsql "update bank_accounts set deleted_at = deleted_at where false"
# Phase 13: a case is never deleted, whose it is never changes, and its history is only appended to
check "amin_app can SELECT disputes" appsql "select count(*) from disputes"
! appsql "delete from disputes" >/dev/null 2>&1 && ok "amin_app cannot DELETE disputes" || bad "amin_app CAN delete disputes"
! appsql "update disputes set user_id = user_id" >/dev/null 2>&1 && ok "amin_app cannot move a case to another customer" || bad "amin_app CAN update disputes.user_id"
check "amin_app can UPDATE disputes.status" appsql "update disputes set status = status where false"
check "amin_app can SELECT dispute_events" appsql "select count(*) from dispute_events"
! appsql "update dispute_events set body = body" >/dev/null 2>&1 && ok "amin_app cannot UPDATE dispute_events" || bad "amin_app CAN update dispute_events"
! appsql "delete from dispute_events" >/dev/null 2>&1 && ok "amin_app cannot DELETE dispute_events" || bad "amin_app CAN delete dispute_events"
grants="$(ownersql "select string_agg(role_id || ':' || permission, ',' order by role_id, permission) from staff_role_permissions where permission in ('disputes.read','users.sessions.revoke','users.pii.reveal')")"
[ "$grants" = "auditor:disputes.read,compliance:users.pii.reveal,compliance:users.sessions.revoke,support:disputes.read,support:users.sessions.revoke" ] \
  && ok "migration 0009: only compliance reveals; support and compliance end sessions; support and auditor read cases" || bad "unexpected grants: $grants"

# Phase 15: a top-up is never deleted, and who pays how much into which pocket through which gateway never changes
check "amin_app can SELECT topups" appsql "select count(*) from topups"
! appsql "delete from topups" >/dev/null 2>&1 && ok "amin_app cannot DELETE topups" || bad "amin_app CAN delete topups"
for col in amount_minor user_id owner_id pocket_id psp psp_sandbox; do
  ! appsql "update topups set $col = $col" >/dev/null 2>&1 && ok "amin_app cannot change topups.$col" || bad "amin_app CAN update topups.$col"
done
check "amin_app can UPDATE topups.next_check_at" appsql "update topups set next_check_at = next_check_at where false"

# ---------------------------------------------------------------- 7. root gate
step "7. Root gate: typecheck, lint, test, build"
# A stale client/.next (from an earlier `next dev`) makes tsc fail on old generated route types.
rm -rf client/.next admin/.next
# Same public variables CI uses; the client and admin builds refuse to run without them. The admin app is built
# for the admin listener's default address, which is also what its browser tests (section 7b) fake.
export NEXT_PUBLIC_API_URL="http://localhost:${PORT:-4000}" NEXT_PUBLIC_AMIAN_URL="https://amian.example" NEXT_PUBLIC_KARIMAN_URL="https://kariman.example"
export NEXT_PUBLIC_ADMIN_API_URL="http://localhost:4001" NEXT_PUBLIC_ENVIRONMENT="staging"
check "npm run typecheck" $NOENV npm run typecheck
check "npm run lint" $NOENV npm run lint
check "npm test (with REDIS_URL_TEST: Redis specs run)" $NOENV npm test
check "npm run build" $NOENV npm run build
if grep -qiE 'skipped|todo' "$LOG_DIR/npm_test_with_REDIS_URL_TEST_Redis_specs_run_.log" 2>/dev/null; then
  warn "some tests were skipped; see .verify-logs/npm_test_with_REDIS_URL_TEST_Redis_specs_run_.log"
fi

# ---------------------------------------------------------------- 7b. admin app browser tests
step "7b. Admin app: browser tests (Playwright, Chromium + Firefox, API faked with page.route)"
# Playwright always downloads its own pinned Chrome for Testing build (cdn.playwright.dev, blocked from some
# countries), even when Chrome is installed. If Google Chrome is on this machine, drive that one instead
# (`channel: "chrome"`; the virtual authenticator is a Chrome DevTools feature, so it works too) and only try to
# download Firefox; when Firefox cannot be downloaded the Firefox project is dropped with a warning.
# Force the old behaviour with PW_USE_SYSTEM_CHROME=0.
if [ "${PW_USE_SYSTEM_CHROME:-}" != 0 ] && { command -v google-chrome >/dev/null 2>&1 || command -v google-chrome-stable >/dev/null 2>&1; }; then
  export PW_USE_SYSTEM_CHROME=1
  ok "using the installed Google Chrome for the browser checks (no Chromium download)"
  # Firefox is optional in this mode: a failed download drops the Firefox project with a warning.
  if bash -c "cd admin && npx playwright install firefox" >"$LOG_DIR/playwright_firefox.log" 2>&1; then
    ok "playwright firefox installed"
  else
    export PW_SKIP_FIREFOX=1
    warn "Firefox could not be downloaded (see .verify-logs/playwright_firefox.log): the Firefox half of the admin browser tests is skipped"
  fi
else
  unset PW_USE_SYSTEM_CHROME
  if [ $INSTALL -eq 1 ]; then
    check "playwright browsers + system libraries" bash -c "cd admin && npx playwright install --with-deps chromium firefox"
  else
    check "playwright browsers" bash -c "cd admin && npx playwright install chromium firefox"
  fi
fi
# The built admin app (from the root gate) is served by the config's webServer on port 3200.
check "admin browser tests (sign-in, enrolment, RBAC nav, RTL, axe with colour contrast)" $NOENV npm run test:e2e -w amin-admin

# ---------------------------------------------------------------- 8. redis-specific
step "8. Redis / BullMQ"
# The spike prints "PASS: BullMQ spike" and should then exit; a hang after PASS is reported as a warning.
SPIKE_LOG="$LOG_DIR/BullMQ_spike__120_s_limit__.log"
if REDIS_URL="$REDIS_URL" check "BullMQ spike (120 s limit)" timeout 120 npm run spike:bullmq -w amin-backend; then :
elif grep -q "PASS: BullMQ spike" "$SPIKE_LOG" 2>/dev/null; then
  for i in "${!FAIL[@]}"; do [[ "${FAIL[$i]}" == "BullMQ spike (120 s limit)"* ]] && unset 'FAIL[i]'; done
  FAIL=("${FAIL[@]}")
  warn "BullMQ spike passed but the process did not exit (open handle in backend/scripts/spike-bullmq.ts)"
fi
grep -qE "redis_version=([0-5]\.|6\.[01]\.)" "$SPIKE_LOG" 2>/dev/null && warn "the spike saw Redis older than 6.2: a host redis-server is probably shadowing the container (sudo systemctl disable --now redis-server)"

# ---------------------------------------------------------------- 9. contracts drift
step "9. Contracts drift"
check "npm run contracts" npm run contracts
if [ -z "$(git status --porcelain packages/contracts)" ]; then ok "contracts are committed (no drift)"; else bad "contracts changed after generation: commit them"; fi

# ---------------------------------------------------------------- 10. live server smoke test
step "10. Live server (built output, connected as amin_app)"
PUB="http://127.0.0.1:${PORT:-4000}"; ADM="http://127.0.0.1:${ADMIN_PORT:-4001}"
# A server left over from an earlier run (or the compose backend) would answer instead of the build under test:
# stale CORS headers, OTP codes that never reach server.log, a CIDR restart that never takes the port.
for p in "${PORT:-4000}" "${ADMIN_PORT:-4001}" 3100; do
  if ss -ltn "sport = :$p" 2>/dev/null | grep -q LISTEN; then
    bad "port $p is already in use, so the checks below would hit the wrong server: $(ss -ltnp "sport = :$p" 2>/dev/null | tail -1 | tr -s ' ')"
    STALE_PORT=1
  fi
done
if [ "${STALE_PORT:-0}" = 1 ]; then
  echo "Stop whatever holds those ports (for example: pkill -f 'node dist/main.js'; docker compose stop backend) and run again." >&2
  exit 1
fi
rcli flushdb >/dev/null 2>&1
( cd backend && DATABASE_URL="$APP_URL" NODE_ENV=development exec node dist/main.js >"$LOG_DIR/server.log" 2>&1 ) & echo $! >"$LOG_DIR/server.pid"
SRV="$(cat "$LOG_DIR/server.pid")"
trap 'kill "$SRV" 2>/dev/null' EXIT
for _ in $(seq 1 30); do curl -fs "$PUB/health" >/dev/null 2>&1 && break; sleep 1; done
if curl -fs "$PUB/health" >/dev/null 2>&1; then ok "public listener up on ${PORT:-4000}"; else bad "server did not start (see .verify-logs/server.log)"; fi
curl -fs "$ADM/admin/health" >/dev/null 2>&1 && ok "admin listener up on ${ADMIN_PORT:-4001}" || bad "admin listener not reachable"
code="$(curl -s -o /dev/null -w '%{http_code}' "$PUB/admin/health")"
[ "$code" = 404 ] && ok "admin route is absent on the public port (404)" || bad "public port served /admin/health with $code"
hdr="$(curl -si -H 'x-request-id: verify-123' "$PUB/does-not-exist")"
echo "$hdr" | grep -qi '^x-request-id: verify-123' && ok "x-request-id echoed" || bad "x-request-id not echoed"
echo "$hdr" | grep -qi 'application/problem+json' && ok "errors are problem+json" || bad "404 is not problem+json"

JAR="$LOG_DIR/jar.txt"; rm -f "$JAR"
uuid() { cat /proc/sys/kernel/random/uuid; }   # random UUID v4 (the API requires one in Idempotency-Key)
json_same() { # json_same file1 file2  -> true when both hold the same JSON value (object key order ignored)
  node -e 'const r = (f) => JSON.parse(require("fs").readFileSync(f, "utf8")); process.exit(require("util").isDeepStrictEqual(r(process.argv[1]), r(process.argv[2])) ? 0 : 1)' "$1" "$2"
}
csrf_from() { sed -n 's/.*"csrfToken"[ ]*:[ ]*"\([^"]*\)".*/\1/p'; }
tok="$(curl -s -c "$JAR" -b "$JAR" "$PUB/csrf" | csrf_from)"
[ -n "$tok" ] && ok "GET /csrf returned a token" || bad "no CSRF token in /csrf response"
ORIGIN="${CLIENT_ORIGIN:-http://localhost:3100}"
post() { # post path json [token] [origin]   (a fresh UUID v4 is sent as the idempotency key)
  curl -s -o "$LOG_DIR/last.json" -w '%{http_code}' -c "$JAR" -b "$JAR" -X POST "$PUB$1" \
    -H "Origin: ${4:-$ORIGIN}" ${3:+-H "x-csrf-token: $3"} -H "Idempotency-Key: $(uuid)" \
    -H 'content-type: application/json' -d "$2"
}
PHONE="09121234567"; E164="+989121234567"
c="$(post /auth/otp/request "{\"phone\":\"$PHONE\"}" "")"; [[ "$c" = 403 || "$c" = 400 ]] && ok "request without CSRF token rejected ($c)" || bad "no-CSRF request returned $c"
c="$(post /auth/otp/request "{\"phone\":\"$PHONE\"}" "$tok" http://evil.example)"; [[ "$c" = 403 || "$c" = 400 ]] && ok "bad Origin rejected ($c)" || bad "bad Origin returned $c"
c="$(post /auth/otp/request '{"phone":"02112345678"}' "$tok")"; [ "$c" = 400 ] && ok "landline number -> 400" || bad "landline returned $c"
c="$(post /auth/otp/request "{\"phone\":\"$PHONE\"}" "$tok")"; [[ "$c" = 200 || "$c" = 202 || "$c" = 204 ]] && ok "OTP request accepted ($c)" || bad "OTP request returned $c: $(cat "$LOG_DIR/last.json")"
sleep 1
# FakeSmsSender logs: "one-time code for +98...: 123456" (development only)
CODE="$(grep -aoE "one-time code for \\$E164: [0-9]{6}" "$LOG_DIR/server.log" | tail -1 | grep -oE '[0-9]{6}$')"
[ -n "$CODE" ] && ok "fake SMS code appeared in the server log" || bad "no one-time code line in server log"
c="$(post /auth/otp/request "{\"phone\":\"$PHONE\"}" "$tok")"; [ "$c" = 429 ] && ok "resend cooldown enforced (429)" || warn "second request inside cooldown returned $c ($(grep -o '"code":"[A-Z_]*"' "$LOG_DIR/last.json")); expected 429"
unk="$(post /auth/otp/request '{"phone":"09351112233"}' "$tok")"
[[ "$unk" = 200 || "$unk" = 202 || "$unk" = 204 ]] && ok "unknown phone gets a normal accepted response ($unk)" || bad "unknown phone returned $unk"
c="$(post /auth/legacy-link "{\"phone\":\"$PHONE\"}" "$tok")"; [ "$c" = 501 ] && ok "legacy-link -> 501" || warn "legacy-link returned $c (expected 501): $(cat "$LOG_DIR/last.json")"

c="$(post /auth/otp/verify "{\"phone\":\"$PHONE\",\"code\":\"000000\"}" "$tok")"; [[ "$c" = 400 || "$c" = 401 ]] && ok "wrong code rejected ($c)" || bad "wrong code returned $c"
HDRS="$LOG_DIR/verify.headers"
c="$(curl -s -D "$HDRS" -o "$LOG_DIR/last.json" -w '%{http_code}' -c "$JAR" -b "$JAR" -X POST "$PUB/auth/otp/verify" \
  -H "Origin: $ORIGIN" -H "x-csrf-token: $tok" -H "Idempotency-Key: $(uuid)" -H 'content-type: application/json' \
  -d "{\"phone\":\"$PHONE\",\"code\":\"$CODE\"}")"
[[ "$c" = 200 || "$c" = 201 ]] && ok "correct code logs in ($c)" || bad "verify returned $c: $(cat "$LOG_DIR/last.json")"
tok2="$(csrf_from < "$LOG_DIR/last.json")"
[ -n "$tok2" ] && [ "$tok2" != "$tok" ] && ok "verify returned a new csrfToken (bound to the session)" || bad "verify did not return a new csrfToken"
# Development cookie is kif_sid (no Secure); production is __Host-kif_sid (Secure). Both must be HttpOnly, SameSite=Strict, Path=/, no Domain.
sc="$(grep -ai '^set-cookie: \(__Host-\)\?kif_sid=' "$HDRS")"
if [ -z "$sc" ]; then bad "session cookie (kif_sid) not set"; else
  ok "session cookie set ($(echo "$sc" | sed -E 's/^[^:]*: ([^=]*)=.*/\1/' | tr -d '\r'))"
  for flag in HttpOnly 'SameSite=Strict' 'Path=/'; do
    echo "$sc" | grep -qi "$flag" && ok "cookie flag $flag" || bad "cookie missing flag $flag"
  done
  echo "$sc" | grep -qi 'Domain=' && bad "cookie must not set Domain" || ok "cookie has no Domain"
  warn "Secure / __Host- prefix are production-only; verify them with NODE_ENV=production over HTTPS"
fi
# In development the cookie is not Secure, so the curl jar sends it over plain http.
me="$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$PUB/me")"
[ "$me" = 200 ] && ok "GET /me with the session -> 200" || bad "GET /me with the session returned $me"
sess="$(curl -s -b "$JAR" "$PUB/me/sessions")"
echo "$sess" | grep -q . && ok "GET /me/sessions responds" || bad "/me/sessions empty response"
lo="$(post /auth/logout '{}' "$tok2")"
after="$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$PUB/me")"
[ "$after" = 401 ] && ok "old session rejected after logout (logout returned $lo)" || bad "session still works after logout ($after; logout $lo)"
redis_keys="$(rcli --scan | head -50)"
if echo "$redis_keys" | grep -q "$PHONE"; then bad "raw phone number found in a Redis key"; else ok "no raw phone number in Redis key names"; fi
if rcli --scan | while read -r k; do rcli get "$k" 2>/dev/null; done | grep -q "$CODE"; then bad "raw OTP code found in Redis values"; else ok "no raw OTP code in Redis values"; fi
code="$(curl -s -o /dev/null -w '%{http_code}' "$PUB/me")"; [ "$code" = 401 ] && ok "GET /me without cookie -> 401" || bad "/me without cookie returned $code"

# ---- 10b. Admin listener: staff sign-in with password + TOTP, RBAC, audit (Phase 7)
step "10b. Admin listener (staff identity)"
AORIGIN="${ADMIN_ORIGIN:-http://localhost:3200}"
AJ="$LOG_DIR/admin-jar"            # one cookie jar per "browser": $AJ-<name>.txt
ajar() { echo "$AJ-$1.txt"; }
# acurl <jar> <method> <path> [json] [csrf-token] -> HTTP status; body in last.json, headers in last.headers
acurl() {
  local jar; jar="$(ajar "$1")"; local m="$2" p="$3" body="${4-}" tok="${5-}"
  [ -n "$body" ] || body='{}'
  if [ "$m" = GET ]; then
    curl -s -D "$LOG_DIR/last.headers" -o "$LOG_DIR/last.json" -w '%{http_code}' -c "$jar" -b "$jar" "$ADM$p"
  else
    curl -s -D "$LOG_DIR/last.headers" -o "$LOG_DIR/last.json" -w '%{http_code}' -c "$jar" -b "$jar" -X "$m" "$ADM$p" \
      -H "Origin: $AORIGIN" ${tok:+-H "x-csrf-token: $tok"} -H "Idempotency-Key: $(uuid)" \
      -H 'content-type: application/json' -d "$body"
  fi
}
jfield() { sed -n "s/.*\"$1\"[ ]*:[ ]*\"\([^\"]*\)\".*/\1/p" "$LOG_DIR/last.json" | head -1; }
acsrf() { rm -f "$(ajar "$1")"; curl -s -c "$(ajar "$1")" -b "$(ajar "$1")" "$ADM/admin/csrf" | csrf_from; }
totp_now() { (cd backend && printf %s "$1" | npx --no-install tsx scripts/totp-code.ts); }

V_SUFFIX="$(openssl rand -hex 4)"
V_LOGIN="verify-admin-$V_SUFFIX@example.org"
V_PASS="$(openssl rand -hex 12)-Aa9"       # random on every run; there is no default account anywhere
V_SUPPORT="verify-support-$V_SUFFIX@example.org"
V_SUPPORT_PASS="$(openssl rand -hex 12)-Bb7"
V_SUPPORT_NEW="$(openssl rand -hex 12)-Cc5"

# The only bootstrap path, run non-interactively; it is refused in production and logs nothing secret.
STAFF_BOOTSTRAP_PASSWORD="$V_PASS" check "staff:create-superadmin (non-interactive, throwaway account)" \
  npm run staff:create-superadmin -w amin-backend -- --login "$V_LOGIN" --name "Verify Admin" --password-from-env
! NODE_ENV=production STAFF_BOOTSTRAP_PASSWORD="$V_PASS" npm run staff:create-superadmin -w amin-backend -- --login "x$V_LOGIN" --name "X" --password-from-env >/dev/null 2>&1 \
  && ok "staff:create-superadmin --password-from-env is refused in production" || bad "staff:create-superadmin --password-from-env worked with NODE_ENV=production"

# 1. password only -> partial session -> 401 everywhere
tok="$(acsrf root)"; [ -n "$tok" ] && ok "GET /admin/csrf returned a token" || bad "no admin CSRF token"
c="$(acurl root POST /admin/auth/login '{"login":"'"$V_LOGIN"'","password":"'"$V_PASS"'"}' "")"; [ "$c" = 403 ] && ok "admin login without a CSRF token -> 403" || bad "admin login without CSRF returned $c"
c="$(acurl root POST /admin/auth/login '{"login":"'"$V_LOGIN"'","password":"Wrong-Password-1x"}' "$tok")"; [ "$c" = 401 ] && ok "wrong password -> 401" || bad "wrong password returned $c: $(cat "$LOG_DIR/last.json")"
c="$(acurl root POST /admin/auth/login '{"login":"nobody-'"$V_SUFFIX"'@example.org","password":"Wrong-Password-1x"}' "$tok")"; [ "$c" = 401 ] && ok "unknown login -> 401 (same answer)" || bad "unknown login returned $c"
c="$(acurl root POST /admin/auth/login '{"login":"'"$V_LOGIN"'","password":"'"$V_PASS"'"}' "$tok")"
[ "$c" = 200 ] && ok "password accepted (partial session)" || bad "login returned $c: $(cat "$LOG_DIR/last.json")"
[ "$(jfield next)" = enroll ] && ok "first sign-in is told to enrol an authenticator" || bad "next step was '$(jfield next)'"
tokp="$(csrf_from < "$LOG_DIR/last.json")"
sc="$(grep -ai '^set-cookie: \(__Host-\)\?amin_admin_sid=' "$LOG_DIR/last.headers")"
if [ -z "$sc" ]; then bad "staff session cookie (amin_admin_sid) not set"; else
  ok "staff session cookie set ($(echo "$sc" | sed -E 's/^[^:]*: ([^=]*)=.*/\1/' | tr -d '\r'))"
  for flag in HttpOnly 'SameSite=Strict' 'Path=/'; do echo "$sc" | grep -qi "$flag" && ok "staff cookie flag $flag" || bad "staff cookie missing flag $flag"; done
  echo "$sc" | grep -qi 'Domain=' && bad "staff cookie must not set Domain" || ok "staff cookie has no Domain"
fi
c="$(acurl root GET /admin/me)"; [ "$c" = 401 ] && ok "login without TOTP: GET /admin/me -> 401" || bad "partial session got $c from /admin/me"
[ "$(jfield code)" = TOTP_REQUIRED ] && ok "...with code TOTP_REQUIRED" || bad "401 carried code '$(jfield code)'"
c="$(acurl root GET /admin/staff)"; [ "$c" = 401 ] && ok "login without TOTP: GET /admin/staff -> 401" || bad "partial session got $c from /admin/staff"

# 2. enrolment: this script plays the authenticator app
c="$(acurl root POST /admin/auth/enroll '{}' "$tokp")"; SECRET="$(jfield secret)"
[ "$c" = 200 ] && [ -n "$SECRET" ] && ok "enrolment started (secret returned once)" || bad "enroll returned $c"
CODE1="$(totp_now "$SECRET")"; [ -n "$CODE1" ] && ok "computed the authenticator code" || bad "totp-code script produced nothing (see .verify-logs)"
c="$(acurl root POST /admin/auth/enroll/confirm '{"code":"000000"}' "$tokp")"; [ "$c" = 401 ] && ok "wrong enrolment code -> 401" || bad "wrong enrolment code returned $c"
c="$(acurl root POST /admin/auth/enroll/confirm '{"code":"'"$CODE1"'"}' "$tokp")"
[ "$c" = 200 ] && ok "enrolment confirmed" || bad "enroll/confirm returned $c: $(cat "$LOG_DIR/last.json")"
tokv="$(csrf_from < "$LOG_DIR/last.json")"
[ -n "$tokv" ] && [ "$tokv" != "$tokp" ] && ok "verified session got a new csrfToken" || bad "csrfToken did not change on verification"
mapfile -t RECOVERY < <(sed -n 's/.*"recoveryCodes":\[\([^]]*\)\].*/\1/p' "$LOG_DIR/last.json" | grep -o '[a-z2-9]\{5\}-[a-z2-9]\{5\}')
[ "${#RECOVERY[@]}" -eq 10 ] && ok "ten recovery codes returned" || bad "got ${#RECOVERY[@]} recovery codes"
c="$(acurl root GET /admin/me)"; [ "$c" = 200 ] && ok "verified session: GET /admin/me -> 200" || bad "/admin/me returned $c"
echo "$(cat "$LOG_DIR/last.json")" | grep -q '"staff.manage"' && ok "/admin/me lists the role's permissions" || bad "permissions missing from /admin/me"
c="$(acurl root GET /admin/staff)"; [ "$c" = 200 ] && ok "super_admin: GET /admin/staff -> 200" || bad "/admin/staff returned $c"
pc="$(curl -s -o /dev/null -w '%{http_code}' "$PUB/admin/me")"; [ "$pc" = 404 ] && ok "staff routes are absent on the public port" || bad "public port answered /admin/me with $pc"

# 3. replay and single-use
tok="$(acsrf replay)"; acurl replay POST /admin/auth/login '{"login":"'"$V_LOGIN"'","password":"'"$V_PASS"'"}' "$tok" >/dev/null; tokr="$(csrf_from < "$LOG_DIR/last.json")"
c="$(acurl replay POST /admin/auth/totp '{"code":"'"$CODE1"'"}' "$tokr")"; [ "$c" = 401 ] && ok "TOTP replay of the enrolment code -> 401" || bad "replayed TOTP code returned $c"
RC1="${RECOVERY[0]}"
tok="$(acsrf rec1)"; acurl rec1 POST /admin/auth/login '{"login":"'"$V_LOGIN"'","password":"'"$V_PASS"'"}' "$tok" >/dev/null; tokr="$(csrf_from < "$LOG_DIR/last.json")"
c="$(acurl rec1 POST /admin/auth/totp '{"code":"'"$RC1"'"}' "$tokr")"; [ "$c" = 200 ] && ok "a recovery code signs in" || bad "recovery code returned $c: $(cat "$LOG_DIR/last.json")"
tok="$(acsrf rec2)"; acurl rec2 POST /admin/auth/login '{"login":"'"$V_LOGIN"'","password":"'"$V_PASS"'"}' "$tok" >/dev/null; tokr="$(csrf_from < "$LOG_DIR/last.json")"
c="$(acurl rec2 POST /admin/auth/totp '{"code":"'"$RC1"'"}' "$tokr")"; [ "$c" = 401 ] && ok "the same recovery code a second time -> 401 (single use)" || bad "recovery code reused, got $c"

# 4. RBAC: create a support member through the API, enrol, change password, hit a super_admin route
c="$(acurl root POST /admin/staff '{"login":"'"$V_SUPPORT"'","fullName":"Verify Support","roleId":"support","initialPassword":"'"$V_SUPPORT_PASS"'"}' "$tokv")"
[ "$c" = 201 ] && ok "super_admin created a support member" || bad "create staff returned $c: $(cat "$LOG_DIR/last.json")"
tok="$(acsrf sup)"; acurl sup POST /admin/auth/login '{"login":"'"$V_SUPPORT"'","password":"'"$V_SUPPORT_PASS"'"}' "$tok" >/dev/null; toks="$(csrf_from < "$LOG_DIR/last.json")"
acurl sup POST /admin/auth/enroll '{}' "$toks" >/dev/null; SSECRET="$(jfield secret)"
acurl sup POST /admin/auth/enroll/confirm '{"code":"'"$(totp_now "$SSECRET")"'"}' "$toks" >/dev/null; toks="$(csrf_from < "$LOG_DIR/last.json")"
c="$(acurl sup GET /admin/staff)"; [ "$c" = 403 ] && [ "$(jfield code)" = PASSWORD_CHANGE_REQUIRED ] && ok "new member must change the one-time password first (403)" || bad "support before password change: $c $(jfield code)"
c="$(acurl sup POST /admin/me/password '{"currentPassword":"'"$V_SUPPORT_PASS"'","newPassword":"password1234"}' "$toks")"; [ "$c" = 400 ] && ok "a breached password is refused (400)" || bad "breached password returned $c"
c="$(acurl sup POST /admin/me/password '{"currentPassword":"'"$V_SUPPORT_PASS"'","newPassword":"'"$V_SUPPORT_NEW"'"}' "$toks")"; [ "$c" = 204 ] && ok "member replaced the password" || bad "password change returned $c: $(cat "$LOG_DIR/last.json")"
c="$(acurl sup GET /admin/staff)"; [ "$c" = 403 ] && [ "$(jfield code)" = FORBIDDEN ] && ok "support lacks staff.manage: GET /admin/staff -> 403 FORBIDDEN" || bad "support got $c $(jfield code)"
denied="$(ownersql "select count(*) from audit_log where action='admin.denied' and after->>'permission'='staff.manage'" | tr -d ' ')"
[ "${denied:-0}" -ge 1 ] && ok "the denial was written to audit_log (admin.denied)" || bad "no admin.denied row in audit_log"
reqs="$(ownersql "select count(*) from audit_log where action='admin.request' and actor_kind='staff'" | tr -d ' ')"
[ "${reqs:-0}" -ge 3 ] && ok "admin requests are audited with actor = staff ($reqs rows)" || bad "too few admin.request audit rows: ${reqs:-none}"
c="$(acurl root PUT "/admin/staff/$(ownersql "select id from staff_users where login='$V_SUPPORT'" | tr -d ' ')/role" '{"roleId":"auditor"}' "$tokv")"
[ "$c" = 403 ] && [ "$(jfield code)" = REAUTH_REQUIRED ] && ok "a role change needs a fresh second factor first (403 REAUTH_REQUIRED)" || bad "role change without re-auth returned $c $(jfield code)"

# 5. a later step of the authenticator is accepted once; that same code is then refused
sleep $(( 30 - $(date +%s) % 30 + 1 ))
CODE2="$(totp_now "$SECRET")"
tok="$(acsrf next)"; acurl next POST /admin/auth/login '{"login":"'"$V_LOGIN"'","password":"'"$V_PASS"'"}' "$tok" >/dev/null; tokn="$(csrf_from < "$LOG_DIR/last.json")"
[ "$(jfield next)" = totp ] && ok "an enrolled member is sent to the code step" || bad "next step was '$(jfield next)'"
c="$(acurl next POST /admin/auth/totp '{"code":"'"$CODE2"'"}' "$tokn")"; [ "$c" = 200 ] && ok "the next authenticator code signs in" || bad "next code returned $c: $(cat "$LOG_DIR/last.json")"
tokn="$(csrf_from < "$LOG_DIR/last.json")"
c="$(acurl next POST /admin/auth/reauth '{"code":"'"$CODE2"'"}' "$tokn")"; [ "$c" = 401 ] && ok "that code is spent: re-auth with it -> 401" || bad "re-auth with a used code returned $c"
sleep 31
c="$(acurl next POST /admin/auth/reauth '{"code":"'"$(totp_now "$SECRET")"'"}' "$tokn")"; [ "$c" = 204 ] && ok "re-auth with a fresh code -> 204" || bad "re-auth returned $c: $(cat "$LOG_DIR/last.json")"
c="$(acurl next PUT "/admin/staff/$(ownersql "select id from staff_users where login='$V_SUPPORT'" | tr -d ' ')/role" '{"roleId":"auditor"}' "$tokn")"
[ "$c" = 200 ] && ok "role change after re-auth -> 200" || bad "role change returned $c: $(cat "$LOG_DIR/last.json")"
[ "$(ownersql "select count(*) from audit_log where action='staff.role_changed'" | tr -d ' ')" -ge 1 ] && ok "the role change is in audit_log (staff.role_changed)" || bad "no staff.role_changed audit row"
c="$(acurl sup GET /admin/me)"; [ "$c" = 200 ] && echo "$(cat "$LOG_DIR/last.json")" | grep -q '"audit.read"' && ok "the new role applies to a live session at once" || bad "live session did not pick up the new role ($c)"

# 6. logout, and what must never be at rest or in logs
c="$(acurl next POST /admin/auth/logout '{}' "$tokn")"; [ "$c" = 204 ] && ok "admin logout -> 204" || bad "logout returned $c"
c="$(acurl next GET /admin/me)"; [ "$c" = 401 ] && ok "session is dead after logout" || bad "/admin/me after logout returned $c"
ownersql "select totp_secret_enc from staff_users where login='$V_LOGIN'" | grep -q "^v1:" && ok "TOTP secret is stored sealed (v1: AES-GCM)" || bad "totp_secret_enc is not sealed"
ownersql "select totp_secret_enc||password_hash from staff_users" | grep -q "$SECRET" && bad "plain TOTP secret found in staff_users" || ok "no plain TOTP secret in staff_users"
ownersql "select string_agg(code_hash, ',') from staff_recovery_codes" | grep -q "$RC1" && bad "plain recovery code found in the database" || ok "recovery codes are stored hashed"
ownersql "select string_agg(coalesce(before::text,'')||coalesce(after::text,'')||coalesce(target_id,''), ',') from audit_log" | grep -qE "$V_PASS|$V_SUPPORT_PASS|$V_SUPPORT_NEW|$SECRET|$RC1" && bad "a password, secret or recovery code is in audit_log" || ok "no password, secret or recovery code in audit_log"
if grep -qE "$V_PASS|$V_SUPPORT_PASS|$V_SUPPORT_NEW|$SECRET|$SSECRET|$RC1" "$LOG_DIR/server.log"; then bad "a staff password, secret or recovery code appears in server.log"; else ok "no staff secrets in server.log"; fi
if rcli --scan | grep -q "$V_LOGIN"; then bad "raw staff login in a Redis key"; else ok "no raw staff login in Redis key names"; fi
if rcli --scan | while read -r k; do rcli get "$k" 2>/dev/null; done | grep -qE "$SECRET|$CODE1|$CODE2|$RC1"; then bad "a TOTP secret, code or recovery code in Redis values"; else ok "no TOTP secret or code in Redis values"; fi

# ---- 10c. The admin front-end (built Next output) against the live admin API (Phase 8)
step "10c. Admin app (next start on 3200) against the live admin API"
APPURL="http://localhost:3200"
( cd admin && exec node ../node_modules/next/dist/bin/next start -p 3200 >"$LOG_DIR/admin-app.log" 2>&1 ) & echo $! >"$LOG_DIR/admin-app.pid"
ADMAPP="$(cat "$LOG_DIR/admin-app.pid")"
trap 'kill "$SRV" "$ADMAPP" 2>/dev/null' EXIT
for _ in $(seq 1 30); do curl -fs "$APPURL/login" >/dev/null 2>&1 && break; sleep 1; done
h1="$(curl -si "$APPURL/login")"; h2="$(curl -si "$APPURL/login")"
echo "$h1" | head -1 | grep -q ' 200' && ok "admin app serves /login (200)" || bad "admin app did not answer /login (see .verify-logs/admin-app.log)"
echo "$h1" | grep -q '<html lang="fa" dir="rtl"' && ok "admin page is lang=fa dir=rtl" || bad "admin page lacks lang=fa dir=rtl"
csp="$(echo "$h1" | grep -i '^content-security-policy:' | tr -d '\r')"
echo "$csp" | grep -q "script-src 'self' 'nonce-" && ok "admin CSP has a per-request script nonce" || bad "admin CSP has no script nonce: $csp"
nonce1="$(echo "$csp" | grep -o "nonce-[A-Za-z0-9+/=]*" | head -1)"; nonce2="$(echo "$h2" | grep -i '^content-security-policy:' | grep -o "nonce-[A-Za-z0-9+/=]*" | head -1)"
[ -n "$nonce1" ] && [ "$nonce1" != "$nonce2" ] && ok "the CSP nonce differs on every request" || bad "CSP nonce is not per request ($nonce1 / $nonce2)"
echo "$csp" | grep -q "frame-ancestors 'none'" && ok "admin CSP: frame-ancestors 'none'" || bad "admin CSP lacks frame-ancestors 'none'"
echo "$csp" | grep -q "connect-src 'self' http://localhost:4001;" && ok "admin CSP: connect-src is the admin API only" || bad "admin CSP connect-src unexpected: $csp"
echo "$csp" | grep -oE "script-src[^;]*" | grep -q "unsafe-inline" && bad "admin CSP allows inline scripts" || ok "admin CSP does not allow inline scripts"
for hv in 'strict-transport-security: max-age=' 'x-content-type-options: nosniff' 'x-frame-options: DENY' 'referrer-policy: no-referrer' 'cache-control: no-store' 'x-robots-tag: noindex'; do
  echo "$h1" | grep -qi "^$hv" && ok "admin header $hv" || bad "admin response lacks header: $hv"
done
echo "$h1" | grep -qi '^x-powered-by' && bad "admin app sends X-Powered-By" || ok "no X-Powered-By on the admin app"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$APPURL/does-not-exist")" = 404 ] && ok "admin app: unknown page -> 404" || bad "admin app unknown page did not 404"
# CORS between the admin origin and the live admin listener: one origin, with credentials, nothing else
pre="$(curl -si -X OPTIONS "$ADM/admin/staff" -H "Origin: $AORIGIN" -H 'Access-Control-Request-Method: PUT' -H 'Access-Control-Request-Headers: x-csrf-token,idempotency-key,content-type')"
echo "$pre" | grep -qi "^access-control-allow-origin: $AORIGIN" && ok "CORS: the admin origin is allowed" || bad "CORS preflight did not allow $AORIGIN: $(echo "$pre" | head -8 | tr '\r\n' '|')"
echo "$pre" | grep -qi '^access-control-allow-credentials: true' && ok "CORS: credentials allowed (cookie session)" || bad "CORS preflight lacks allow-credentials"
echo "$pre" | grep -qi '^access-control-allow-headers:.*x-csrf-token' && echo "$pre" | grep -qi '^access-control-allow-headers:.*idempotency-key' && ok "CORS: x-csrf-token and idempotency-key headers allowed" || bad "CORS preflight does not allow the CSRF/idempotency headers"
evil="$(curl -si -X OPTIONS "$ADM/admin/staff" -H 'Origin: http://evil.example' -H 'Access-Control-Request-Method: PUT')"
echo "$evil" | grep -qi '^access-control-allow-origin: http://evil.example' && bad "CORS allowed a foreign origin" || ok "CORS: a foreign origin gets no allow-origin"
# Phase 9: the CORS default is GET, HEAD, POST; a browser DELETE (passkeys, sessions) or PUT (staff role) fails its preflight without this
echo "$pre" | grep -qi '^access-control-allow-methods:.*PUT' && ok "CORS (admin): PUT is allowed" || bad "CORS (admin) does not allow PUT: $(echo "$pre" | grep -i allow-methods)"
prep="$(curl -si -X OPTIONS "$PUB/me/passkeys/x" -H "Origin: $ORIGIN" -H 'Access-Control-Request-Method: DELETE' -H 'Access-Control-Request-Headers: x-csrf-token,idempotency-key')"
echo "$prep" | grep -qi '^access-control-allow-methods:.*DELETE' && ok "CORS (public): DELETE is allowed" || bad "CORS (public) does not allow DELETE: $(echo "$prep" | grep -i allow-methods)"
# A real browser against the real API: enrol, create a support user, limited nav (admin/e2e-live/live.spec.ts)
V2_LOGIN="verify-live-$V_SUFFIX@example.org"; V2_PASS="$(openssl rand -hex 12)-Dd3"
STAFF_BOOTSTRAP_PASSWORD="$V2_PASS" check "staff:create-superadmin (account for the browser run)" \
  npm run staff:create-superadmin -w amin-backend -- --login "$V2_LOGIN" --name "Verify Live" --password-from-env
LIVE_ADMIN_LOGIN="$V2_LOGIN" LIVE_ADMIN_PASSWORD="$V2_PASS" LIVE_ADMIN_URL="$APPURL" LIVE_ADMIN_API_URL="http://localhost:4001" \
  check "admin app in a real browser against the live API (enrol, create user, limited nav; about 1.5 min)" \
  bash -c "cd admin && npx playwright test -c playwright.live.config.ts"
if grep -q "$V2_PASS" "$LOG_DIR/server.log" "$LOG_DIR/admin-app.log" 2>/dev/null; then bad "the live account's password appears in a server log"; else ok "no live-run password in the API or admin-app logs"; fi
[ -s "$LOG_DIR/admin-app.log" ] && grep -aiE 'error|unhandled' "$LOG_DIR/admin-app.log" | head -3 | grep -q . && warn "admin-app.log has error lines: see .verify-logs/admin-app.log"
kill "$ADMAPP" 2>/dev/null
trap 'kill "$SRV" 2>/dev/null' EXIT

# ---- 10d. Passkeys and step-up in a real browser with a virtual authenticator (Phase 9)
step "10d. Passkeys: Chromium virtual authenticator against the live public API"
# The spec serves its own page on :3100 (the customer app's origin, so rpId and CORS match), reads the one-time
# codes the development server logs, and needs about 70 s (the resend cooldown between its two codes).
PK_RAN=0
if ss -ltn 2>/dev/null | grep -q ':3100 '; then
  warn "port 3100 is in use (a dev client?): stop it and re-run to get the passkey browser check"
else
  PK_RAN=1
  LIVE_API_URL="http://localhost:${PORT:-4000}" LIVE_SMS_LOG="$LOG_DIR/server.log" \
    check "passkeys in a real browser (step-up refused, OTP step-up, register, passkey sign-in, passkey step-up, remove; about 70 s)" \
    bash -c "cd client && npx playwright test -c playwright.live.config.ts"
fi
if [ $PK_RAN -eq 1 ]; then
pk_rows="$(ownersql "select count(*) from passkeys where revoked_at is not null")"
[ "${pk_rows:-0}" -ge 1 ] 2>/dev/null && ok "the removed passkey is kept with revoked_at set (not deleted)" || bad "no revoked passkey row after the browser run ($pk_rows)"
for act in passkey.registered auth.login_passkey auth.step_up passkey.revoked; do
  n="$(ownersql "select count(*) from audit_log where action = '$act'")"
  [ "${n:-0}" -ge 1 ] 2>/dev/null && ok "audit_log has $act ($n)" || bad "audit_log has no $act entry"
done
fi
ownersql "select string_agg(coalesce(before::text,'')||coalesce(after::text,'')||coalesce(target_id,''), ',') from audit_log where action like 'passkey.%' or action = 'auth.step_up'" | grep -qiE 'public_key|credential_id|attestation|signature' && bad "key material or a signature is in audit_log" || ok "no key material in the passkey audit rows"
# Challenge and step-up keys must always expire (a key without a TTL would live forever)
nottl=0; for k in $(rcli --scan --pattern 'pk:*') $(rcli --scan --pattern 'stepup:*'); do [ "$(rcli ttl "$k" | tr -d '\r')" -gt 0 ] 2>/dev/null || nottl=$((nottl+1)); done
[ "$nottl" -eq 0 ] && ok "every passkey challenge and step-up key in Redis has a TTL" || bad "$nottl passkey/step-up key(s) in Redis have no TTL"
if rcli --scan | while read -r k; do rcli get "$k" 2>/dev/null; done | grep -qE 'attestationObject|clientDataJSON|"signature"'; then bad "a raw WebAuthn response is stored in Redis"; else ok "no raw WebAuthn response in Redis"; fi
grep -aiE 'attestationObject|clientDataJSON|authenticatorData' "$LOG_DIR/server.log" | head -1 | grep -q . && bad "a WebAuthn payload appears in server.log" || ok "no WebAuthn payload in server.log"

# ---- 10e. KYC and bank accounts over HTTP, with the fake providers (Phase 10)
step "10e. KYC levels, limits and bank accounts (fake providers; the poller runs every second)"
# Fake rules (backend/src/kyc/fakes.ts): a national ID starting with 9 belongs to another mobile number; an IBAN
# ending in 1 is owned by the verified person «علی رضایی», 9 by someone else, 8 is unknown, 7 is closed.
mknid() { node -e 'const n=process.argv[1];let s=0;for(let i=0;i<9;i++)s+=n[i]*(10-i);const r=s%11;console.log(n+(r<2?r:11-r))' "$1"; }
mkiban() { node -e 'const b=process.argv[1];let r=0;for(const ch of b+"182700")r=(r*10+Number(ch))%97;console.log("IR"+String(98-r).padStart(2,"0")+b)' "$1"; }
# Random per run: the database keeps its rows between runs, and a national ID or a mobile number is unique.
RND8="$(shuf -i 10000000-99999999 -n 1)"; RND7="$(shuf -i 1000000-9999999 -n 1)"
NID="$(mknid "1$RND8")"; STRANGER_NID="$(mknid "9$RND8")"
IBAN_OWN="$(mkiban "05401051800${RND8}001")"; IBAN_OTHER="$(mkiban "05401051800${RND8}009")"
IBAN_BADSUM="IR00${IBAN_OWN:4}"
# Any check digit but the right one. (Forcing it to 0 sent the valid ID whenever the check digit already was 0.)
BAD_NID="${NID%?}$(( (${NID: -1} + 1) % 10 ))"
J2="$LOG_DIR/jar-kyc.txt"; rm -f "$J2"
PHONE2="0937${RND7}"; E2="+98937${RND7}"
KTOK="$(curl -s -c "$J2" -b "$J2" "$PUB/csrf" | csrf_from)"
kcall() { # kcall METHOD path [json]  -> status; body in last.json. Sends the CSRF token, Origin and a fresh UUID v4 key.
  curl -s -o "$LOG_DIR/last.json" -w '%{http_code}' -c "$J2" -b "$J2" -X "$1" "$PUB$2" \
    -H "Origin: $ORIGIN" -H "x-csrf-token: $KTOK" -H "Idempotency-Key: $(uuid)" \
    ${3:+-H 'content-type: application/json' -d "$3"}   # no content-type without a body: Fastify answers 400 to an empty JSON body
}
kcall POST /auth/otp/request "{\"phone\":\"$PHONE2\"}" >/dev/null; sleep 1
KCODE="$(grep -aoE "one-time code for \\$E2: [0-9]{6}" "$LOG_DIR/server.log" | tail -1 | grep -oE '[0-9]{6}$')"
c="$(kcall POST /auth/otp/verify "{\"phone\":\"$PHONE2\",\"code\":\"$KCODE\"}")"
KTOK="$(csrf_from < "$LOG_DIR/last.json")"
[[ "$c" = 200 ]] && ok "second customer signed in for the KYC checks" || bad "KYC customer sign-in returned $c: $(cat "$LOG_DIR/last.json")"
grep -q '"kycLevel":0' "$LOG_DIR/last.json" && ok "a new account starts at KYC level 0" || bad "new account is not at level 0: $(cat "$LOG_DIR/last.json")"

c="$(kcall POST /bank-accounts "{\"iban\":\"$IBAN_OWN\"}")"
[ "$c" = 403 ] && grep -q KYC_REQUIRED "$LOG_DIR/last.json" && ok "a bank account needs a verified identity first (403 KYC_REQUIRED)" || bad "bank account at level 0 returned $c"
c="$(kcall POST /kyc/2/start '{}')"
[ "$c" = 409 ] && grep -q KYC_PREREQUISITE "$LOG_DIR/last.json" && ok "level 2 needs level 1 first (409 KYC_PREREQUISITE)" || bad "level 2 at level 0 returned $c"
c="$(kcall POST /kyc/identity "{\"nationalId\":\"$BAD_NID\",\"birthDate\":{\"year\":1370,\"month\":5,\"day\":17}}")"
[ "$c" = 400 ] && grep -q NATIONAL_ID_INVALID "$LOG_DIR/last.json" && ok "a national ID with a bad check digit is refused (400)" || bad "bad national ID $BAD_NID (valid one: $NID) returned $c: $(cat "$LOG_DIR/last.json")"
c="$(kcall POST /kyc/identity "{\"nationalId\":\"$STRANGER_NID\",\"birthDate\":{\"year\":1370,\"month\":5,\"day\":17}}")"
[ "$c" = 422 ] && grep -q KYC_IDENTITY_MISMATCH "$LOG_DIR/last.json" && ok "Shahkar mismatch is refused (422 KYC_IDENTITY_MISMATCH)" || bad "mismatching national ID returned $c: $(cat "$LOG_DIR/last.json")"
c="$(kcall PATCH /me '{"kycLevel":3}')"
[[ "$c" = 404 || "$c" = 405 ]] && ok "there is no way to set your own level ($c)" || bad "PATCH /me returned $c"
c="$(kcall POST /kyc/identity "{\"nationalId\":\"$NID\",\"birthDate\":{\"year\":1370,\"month\":5,\"day\":17}}")"
[ "$c" = 200 ] && ok "identity verified (level 1)" || bad "identity check returned $c: $(cat "$LOG_DIR/last.json")"
me2="$(curl -s -b "$J2" "$PUB/me")"; echo "$me2" | grep -q '"kycLevel":1' && ok "GET /me shows level 1" || bad "GET /me after identity: $me2"
lim="$(curl -s -b "$J2" "$PUB/me/limits")"; echo "$lim" | grep -q '"dailyTxMinor":"50000000"' && ok "GET /me/limits reads the level-1 row from kyc_limits" || bad "limits: $lim"
c="$(kcall POST /kyc/identity "{\"nationalId\":\"$NID\",\"birthDate\":{\"year\":1370,\"month\":5,\"day\":17}}")"
[ "$c" = 409 ] && ok "identity cannot be verified twice (409)" || bad "second identity check returned $c"

# bank accounts
c="$(kcall POST /bank-accounts "{\"iban\":\"$IBAN_BADSUM\"}")"
[ "$c" = 400 ] && grep -q IBAN_INVALID "$LOG_DIR/last.json" && ok "an IBAN with a wrong checksum is refused (400 IBAN_INVALID)" || bad "bad IBAN returned $c"
c="$(kcall POST /bank-accounts "{\"iban\":\"$IBAN_OTHER\"}")"
[ "$c" = 422 ] && grep -q BANK_OWNER_MISMATCH "$LOG_DIR/last.json" && ok "someone else's IBAN is refused (422 BANK_OWNER_MISMATCH)" || bad "foreign IBAN returned $c: $(cat "$LOG_DIR/last.json")"
c="$(kcall POST /bank-accounts "{\"iban\":\"$IBAN_OWN\"}")"
[ "$c" = 201 ] && ok "the customer's own IBAN is added (201)" || bad "own IBAN returned $c: $(cat "$LOG_DIR/last.json")"
grep -q "$IBAN_OWN" "$LOG_DIR/last.json" && bad "the response carries the full IBAN" || ok "the response shows the IBAN masked"
BANK_ID="$(sed -n 's/.*"id":"\([^"]*\)".*/\1/p' "$LOG_DIR/last.json" | head -1)"
c="$(kcall POST /bank-accounts "{\"iban\":\"$IBAN_OWN\"}")"
[ "$c" = 409 ] && ok "the same IBAN twice is refused (409)" || bad "duplicate IBAN returned $c"
c="$(kcall DELETE "/bank-accounts/$BANK_ID")"
[ "$c" = 401 ] && grep -q STEP_UP_REQUIRED "$LOG_DIR/last.json" && grep -q bank_account "$LOG_DIR/last.json" && ok "removing a bank account needs a step-up (401 STEP_UP_REQUIRED, purpose bank_account)" || bad "DELETE without step-up returned $c: $(cat "$LOG_DIR/last.json")"
prep="$(curl -si -X OPTIONS "$PUB/bank-accounts/$BANK_ID" -H "Origin: $ORIGIN" -H 'Access-Control-Request-Method: DELETE' -H 'Access-Control-Request-Headers: x-csrf-token,idempotency-key')"
echo "$prep" | grep -qi '^access-control-allow-methods:.*DELETE' && ok "CORS preflight allows DELETE for /bank-accounts/{id}" || bad "CORS preflight does not allow DELETE for bank accounts"
curl -s -b "$J2" "$PUB/bank-accounts" | grep -q '"bankName":"بانک پارسیان"' && ok "GET /bank-accounts lists the account with its bank name" || bad "bank account list lacks the account"

# level 2: a provider case, decided by the poller or the webhook (never by the customer)
decided_before="$(ownersql "select count(*) from audit_log where action = 'kyc.case_decided'")"
c="$(kcall POST /kyc/2/start '{}')"
[ "$c" = 201 ] && grep -q '"status":"pending"' "$LOG_DIR/last.json" && ok "level-2 case opened (201, pending)" || bad "level-2 start returned $c: $(cat "$LOG_DIR/last.json")"
c="$(kcall POST /kyc/2/start '{}')"
[ "$c" = 409 ] && grep -q KYC_CASE_OPEN "$LOG_DIR/last.json" && ok "a second open case is refused (409 KYC_CASE_OPEN)" || bad "second start returned $c"
REF="$(ownersql "select provider_ref from kyc_cases where level = 2 order by created_at desc limit 1")"
whook() { curl -s -o "$LOG_DIR/last.json" -w '%{http_code}' -X POST "$PUB/webhooks/kyc" -H 'content-type: application/json' ${1:+-H "x-webhook-secret: $1"} -d "{\"providerRef\":\"$REF\"}"; }
c="$(whook "")"; [ "$c" = 403 ] && ok "webhook without the secret -> 403" || bad "webhook without secret returned $c"
c="$(whook "wrong-secret-0123456789")"; [ "$c" = 403 ] && ok "webhook with a wrong secret -> 403" || bad "webhook with wrong secret returned $c"
sleep 4   # the fake approves 2 s after opening; the poller (KYC_POLL_MS=1000) then applies it
c="$(whook "$KYC_WEBHOOK_SECRET")"; [ "$c" = 200 ] && ok "webhook with the secret -> 200" || bad "webhook with the secret returned $c"
me2="$(curl -s -b "$J2" "$PUB/me")"; echo "$me2" | grep -q '"kycLevel":2' && ok "the provider's approval raised the level to 2" || bad "level not 2 after the case was approved: $me2"
decided_after="$(ownersql "select count(*) from audit_log where action = 'kyc.case_decided'")"
[ "$((decided_after - decided_before))" = 1 ] && ok "the case was decided exactly once (poller and webhook did not both apply it)" || bad "kyc.case_decided rows went $decided_before -> $decided_after (expected +1)"

# what must never be at rest or in logs
for act in kyc.identity_verified kyc.identity_failed kyc.case_started kyc.case_decided kyc.level_changed bank_account.added bank_account.rejected; do
  n="$(ownersql "select count(*) from audit_log where action = '$act'")"
  [ "${n:-0}" -ge 1 ] 2>/dev/null && ok "audit_log has $act ($n)" || bad "audit_log has no $act entry"
done
n="$(ownersql "select count(*) from users where national_id_enc like '%$NID%' or national_id_hash like '%$NID%'")"
[ "${n:-1}" = 0 ] && ok "the national ID is not in the users table in the clear" || bad "the national ID is stored in the clear"
n="$(ownersql "select count(*) from users where national_id_enc like 'v1:%' and national_id_hash is not null and identity_verified_at is not null")"
[ "${n:-0}" -ge 1 ] 2>/dev/null && ok "the national ID is stored sealed (v1:...) with a lookup hash" || bad "no sealed national ID found"
ownersql "select string_agg(coalesce(before::text,'')||coalesce(after::text,'')||coalesce(target_id,''), ',') from audit_log" | grep -qE "$NID|$STRANGER_NID|$IBAN_OWN|$IBAN_OTHER|مریم" && bad "a national ID, IBAN or stranger's name is in audit_log" || ok "no national ID, IBAN or stranger's name in audit_log"
grep -aqE "$NID|$STRANGER_NID|$IBAN_OWN|$IBAN_OTHER" "$LOG_DIR/server.log" && bad "a national ID or IBAN appears in server.log" || ok "no national ID or IBAN in server.log"
if rcli --scan | while read -r k; do rcli get "$k" 2>/dev/null; done | grep -qE "$NID|$IBAN_OWN"; then bad "a national ID or IBAN is in Redis"; else ok "no national ID or IBAN in Redis"; fi
nottl=0; for k in $(rcli --scan --pattern 'kyc:*') $(rcli --scan --pattern 'bank:*'); do [ "$(rcli ttl "$k" | tr -d '\r')" -gt 0 ] 2>/dev/null || nottl=$((nottl+1)); done
[ "$nottl" -eq 0 ] && ok "every KYC and bank rate-limit key in Redis has a TTL" || bad "$nottl KYC/bank key(s) in Redis have no TTL"

# ---- 10f. Wallet, pockets, transactions and the pocket lock over HTTP (Phase 11)
step "10f. Wallet, pockets, transactions and the irreversible pocket lock"
c="$(curl -s -o /dev/null -w '%{http_code}' "$PUB/wallet")"
[ "$c" = 401 ] && ok "GET /wallet without a session -> 401" || bad "/wallet without a session returned $c"
for path in /assets /pockets /transactions; do
  c="$(curl -s -o /dev/null -w '%{http_code}' "$PUB$path")"; [ "$c" = 401 ] && ok "GET $path without a session -> 401" || bad "$path without a session returned $c"
done
as="$(curl -s -b "$J2" "$PUB/assets")"
echo "$as" | grep -q '"id":"rial"' && echo "$as" | grep -q '"decimals":3' && ok "GET /assets lists rial and gold (3 decimals)" || bad "assets: $(echo "$as" | cut -c1-200)"
echo "$as" | grep -qi 'price' && bad "GET /assets carries a price" || ok "GET /assets carries no price"
w="$(curl -s -D "$LOG_DIR/wallet.headers" -b "$J2" "$PUB/wallet")"
echo "$w" | grep -q '"totalMinor":"0"' && echo "$w" | grep -q '"complete":true' && echo "$w" | grep -q '"holdings":\[\]' && ok "a new customer's wallet is empty and totalled by the server" || bad "wallet: $w"
grep -qi '^cache-control:.*no-store' "$LOG_DIR/wallet.headers" && ok "the wallet is Cache-Control: no-store" || bad "the wallet response is cacheable"
pk="$(curl -s -b "$J2" "$PUB/pockets")"
# count pockets, not the string: a refused action's params also say "kind":"system"
nsys="$(echo "$pk" | grep -o '"kind":"system","code":"' | wc -l)"
[ "$nsys" = 6 ] && echo "$pk" | grep -q '"code":"main"' && ok "six default pockets exist from the first sign-in" || bad "found $nsys system pockets: $(echo "$pk" | cut -c1-300)"
MAIN_ID="$(echo "$pk" | sed -n 's/.*"id":"\([^"]*\)","kind":"system","code":"main".*/\1/p')"
c="$(kcall POST /pockets '{"name":"سفر","goalMinor":"5000000"}')"
[ "$c" = 201 ] && grep -q '"kind":"goal"' "$LOG_DIR/last.json" && ok "a goal pocket is created (201)" || bad "create pocket returned $c: $(cat "$LOG_DIR/last.json")"
GOAL_ID="$(sed -n 's/.*"id":"\([^"]*\)".*/\1/p' "$LOG_DIR/last.json" | head -1)"
PKEY="$(uuid)"
for i in 1 2; do
  curl -s -D "$LOG_DIR/pk$i.headers" -o "$LOG_DIR/pk$i.json" -c "$J2" -b "$J2" -X POST "$PUB/pockets" -H "Origin: $ORIGIN" -H "x-csrf-token: $KTOK" \
    -H "Idempotency-Key: $PKEY" -H 'content-type: application/json' -d '{"name":"ماشین"}' >/dev/null
done
# compared as JSON, not byte for byte: the stored response comes back from jsonb with its keys reordered
grep -qi '^idempotent-replayed: true' "$LOG_DIR/pk2.headers" && ! grep -qi '^idempotent-replayed' "$LOG_DIR/pk1.headers" && json_same "$LOG_DIR/pk1.json" "$LOG_DIR/pk2.json" && ok "the same Idempotency-Key replays the same pocket" || bad "pocket creation was not replayed: first $(head -1 "$LOG_DIR/pk1.headers" | tr -d '\r') $(cut -c1-150 "$LOG_DIR/pk1.json"), second $(head -1 "$LOG_DIR/pk2.headers" | tr -d '\r') $(cut -c1-150 "$LOG_DIR/pk2.json")"
n="$(ownersql "select count(*) from pockets where name = 'ماشین' and owner_id = (select owner_id from pockets where id = '$GOAL_ID')")"
[ "$n" = 1 ] && ok "the replayed request created only one pocket" || bad "the replayed request left $n pockets"
c="$(kcall PATCH "/pockets/$MAIN_ID" '{"name":"x"}')"
[ "$c" = 403 ] && grep -q pocket_kind "$LOG_DIR/last.json" && ok "the main pocket cannot be renamed (403 ASSET_RULE)" || bad "renaming the main pocket returned $c"
c="$(kcall PATCH "/pockets/$GOAL_ID" '{"name":"سفر شمال"}')"
[ "$c" = 200 ] && ok "a goal pocket is renamed" || bad "rename returned $c"
c="$(kcall PATCH "/pockets/$GOAL_ID" '{}')"; [ "$c" = 400 ] && ok "an empty pocket change -> 400 VALIDATION" || bad "empty PATCH returned $c"
prep="$(curl -si -X OPTIONS "$PUB/pockets/$GOAL_ID" -H "Origin: $ORIGIN" -H 'Access-Control-Request-Method: PATCH' -H 'Access-Control-Request-Headers: x-csrf-token,idempotency-key')"
echo "$prep" | grep -qi '^access-control-allow-methods:.*PATCH' && ok "CORS preflight allows PATCH for /pockets/{id}" || bad "CORS preflight does not allow PATCH"

LOCK_UNTIL="$(date -u -d '+30 days' +%Y-%m-%dT%H:%M:%S.000Z)"; SHORTER="$(date -u -d '+10 days' +%Y-%m-%dT%H:%M:%S.000Z)"
c="$(kcall POST "/pockets/$GOAL_ID/lock" "{\"until\":\"$LOCK_UNTIL\"}")"
[ "$c" = 401 ] && grep -q STEP_UP_REQUIRED "$LOG_DIR/last.json" && grep -q pocket_lock "$LOG_DIR/last.json" && ok "locking a pocket needs a step-up (401 STEP_UP_REQUIRED, purpose pocket_lock)" || bad "lock without step-up returned $c: $(cat "$LOG_DIR/last.json")"
echo "  (waiting 61 s: the step-up one-time code shares the sign-in's 60 s resend cooldown)"; sleep 61
c="$(kcall POST /auth/step-up/otp/request '{"purpose":"pocket_lock"}')"; [ "$c" = 202 ] && ok "step-up code requested" || bad "step-up request returned $c: $(cat "$LOG_DIR/last.json")"
sleep 1
SCODE="$(grep -aoE "one-time code for \\$E2: [0-9]{6}" "$LOG_DIR/server.log" | tail -1 | grep -oE '[0-9]{6}$')"
c="$(kcall POST /auth/step-up/otp "{\"purpose\":\"pocket_lock\",\"code\":\"$SCODE\"}")"; [ "$c" = 200 ] && ok "step-up passed" || bad "step-up verify returned $c: $(cat "$LOG_DIR/last.json")"
c="$(kcall POST "/pockets/$GOAL_ID/lock" "{\"until\":\"$LOCK_UNTIL\"}")"
[ "$c" = 200 ] && grep -q '"lockedUntil":"' "$LOG_DIR/last.json" && ok "the pocket is locked until $LOCK_UNTIL" || bad "lock returned $c: $(cat "$LOG_DIR/last.json")"
c="$(kcall POST "/pockets/$GOAL_ID/lock" "{\"until\":\"$SHORTER\"}")"
[ "$c" = 403 ] && grep -q POCKET_LOCKED "$LOG_DIR/last.json" && ok "a lock can never be shortened (403 POCKET_LOCKED)" || bad "shorter lock returned $c: $(cat "$LOG_DIR/last.json")"
curl -s -b "$J2" "$PUB/pockets" | grep -q '"code":"POCKET_LOCKED"' && ok "the locked pocket's allowedActions say POCKET_LOCKED" || bad "allowedActions do not mention the lock"
c="$(kcall POST "/pockets/$MAIN_ID/lock" "{\"until\":\"$LOCK_UNTIL\"}")"
[ "$c" = 403 ] && grep -q pocket_kind "$LOG_DIR/last.json" && ok "the main pocket cannot be locked" || bad "locking the main pocket returned $c"

tx="$(curl -s -b "$J2" "$PUB/transactions")"; echo "$tx" | grep -q '"items":\[\]' && ok "GET /transactions is empty for a customer with no postings" || bad "transactions: $tx"
c="$(curl -s -o /dev/null -w '%{http_code}' -b "$J2" "$PUB/transactions/KF-ZZZZZZZZZZ")"; [ "$c" = 404 ] && ok "an unknown transaction reference -> 404" || bad "unknown ref returned $c"
c="$(curl -s -o /dev/null -w '%{http_code}' -b "$J2" "$PUB/transactions?limit=0")"; [ "$c" = 400 ] && ok "a bad transactions query -> 400" || bad "limit=0 returned $c"
for act in pocket.created pocket.updated pocket.locked; do
  n="$(ownersql "select count(*) from audit_log where action = '$act'")"; [ "${n:-0}" -ge 1 ] 2>/dev/null && ok "audit_log has $act" || bad "audit_log has no $act"
done
n="$(ownersql "select count(*) from information_schema.columns where table_name='ledger_transactions' and column_name='ref'")"
[ "$n" = 1 ] && ok "ledger_transactions has the ref column (migration 0008)" || bad "no ledger_transactions.ref column"
n="$(ownersql "select count(*) from pockets p join owners o on o.id = p.owner_id where o.kind = 'user' and p.kind = 'system'")"
[ "${n:-0}" -ge 6 ] 2>/dev/null && ok "default pockets are stored for customers ($n)" || bad "default pockets missing in the database"

# ---- 10i. Top-up through the fake gateway (Phase 15)
step "10i. Top-up: production settings, fake gateway page, callback without a session, verification, the worker"
# loadEnv alone, as production would call it. Everything but the setting under test is valid.
prodenv() {
  (cd backend && env NODE_ENV=production SMS_PROVIDER=kavenegar KAVENEGAR_API_KEY=x KAVENEGAR_OTP_TEMPLATE=x KYC_PROVIDER=none \
    DATABASE_URL=postgres://x:x@localhost:5432/x REDIS_URL=redis://localhost:6379 PORT=4000 ADMIN_PORT=4001 \
    COOKIE_SECRET=verify-verify-verify-verify-verify-verify ENCRYPTION_KEY=0000000000000000000000000000000000000000000000000000000000000000 \
    CLIENT_ORIGIN=https://app.example.ir WEBAUTHN_RP_ID=app.example.ir WEBAUTHN_ORIGIN=https://app.example.ir \
    PSP_PROVIDER=zarinpal ZARINPAL_MERCHANT_ID=00000000-0000-4000-8000-000000000000 ZARINPAL_SANDBOX=false \
    PSP_CALLBACK_BASE_URL=https://api.example.ir "$@" node -e 'require("./dist/config/env").loadEnv()' 2>&1)
}
prodenv >"$LOG_DIR/prodenv.log" && ok "production boots with the Zarinpal gateway and an https callback" || bad "valid production settings were refused (see .verify-logs/prodenv.log)"
for pair in "PSP_PROVIDER=fake|PSP_PROVIDER=fake" "ZARINPAL_SANDBOX=true|ZARINPAL_SANDBOX" "PSP_CALLBACK_BASE_URL=http://api.example.ir|PSP_CALLBACK_BASE_URL" "ZARINPAL_MERCHANT_ID=|ZARINPAL_MERCHANT_ID"; do
  out="$(prodenv "${pair%%|*}")" && bad "production accepted ${pair%%|*}" || { echo "$out" | grep -q "${pair#*|}" && ok "production refuses ${pair%%|*}" || bad "${pair%%|*} failed for another reason: $(echo "$out" | tail -3 | tr '\n' ' ')"; }
done

jval() { node -e 'let v=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));for(const k of process.argv[2].split("."))v=v?.[k];console.log(v??"")' "$LOG_DIR/last.json" "$1"; }
loc() { curl -s -o /dev/null -D - "$1" | sed -n 's/^[Ll]ocation: //p' | tr -d '\r'; }   # where a redirect points; sends no cookie
tstatus() { curl -s -o "$LOG_DIR/last.json" -b "$J2" "$PUB/topups/$1"; jval status; }
twait() { local s=""; for _ in $(seq 1 "$3"); do s="$(tstatus "$1")"; [ "$s" = "$2" ] && break; sleep 1; done; [ "$s" = "$2" ]; }
wtotal() { curl -s -o "$LOG_DIR/last.json" -b "$J2" "$PUB/wallet"; jval totals.totalMinor; }
postings() { ownersql "select count(*) from ledger_transactions where idempotency_key = 'op:$1:settle'"; }
psp_clearing() { ownersql "select a.balance from accounts a join pockets p on p.id = a.pocket_id where p.code = 'psp_clearing' and a.asset_id = 'rial' and a.state = 'free'"; }
TOPBODY="{\"pocketId\":\"$MAIN_ID\",\"amountMinor\":\"1000000\"}"
new_topup() { # sets TID and TURL
  local c; c="$(kcall POST /topups "$TOPBODY")"
  [ "$c" = 201 ] || bad "starting a top-up returned $c: $(cat "$LOG_DIR/last.json")"
  TID="$(jval topup.id)"; TURL="$(jval redirectUrl)"
}

c="$(curl -s -o /dev/null -w '%{http_code}' "$PUB/topups/$(uuid)")"; [ "$c" = 401 ] && ok "GET /topups/{id} without a session -> 401" || bad "top-up read without a session returned $c"
c="$(kcall POST /topups "{\"pocketId\":\"$MAIN_ID\",\"amountMinor\":\"9999\"}")"
[ "$c" = 422 ] && grep -q AMOUNT_OUT_OF_RANGE "$LOG_DIR/last.json" && ok "below the minimum -> 422 AMOUNT_OUT_OF_RANGE" || bad "9999 rial returned $c: $(cat "$LOG_DIR/last.json")"
c="$(kcall POST /topups "{\"pocketId\":\"$MAIN_ID\",\"amountMinor\":1000000}")"; [ "$c" = 400 ] && ok "an amount sent as a number -> 400" || bad "numeric amount returned $c"
c="$(kcall POST /topups "{\"pocketId\":\"$(uuid)\",\"amountMinor\":\"1000000\"}")"; [ "$c" = 404 ] && ok "a pocket that is not yours -> 404" || bad "foreign pocket returned $c"

TOTAL0="$(wtotal)"; CLEAR0="$(psp_clearing)"
TKEY="$(uuid)"
for i in 1 2; do
  curl -s -D "$LOG_DIR/top$i.headers" -o "$LOG_DIR/top$i.json" -c "$J2" -b "$J2" -X POST "$PUB/topups" -H "Origin: $ORIGIN" -H "x-csrf-token: $KTOK" \
    -H "Idempotency-Key: $TKEY" -H 'content-type: application/json' -d "$TOPBODY" >/dev/null
done
grep -qi '^idempotent-replayed: true' "$LOG_DIR/top2.headers" && json_same "$LOG_DIR/top1.json" "$LOG_DIR/top2.json" && ok "the same Idempotency-Key replays the same top-up" || bad "top-up not replayed: $(head -1 "$LOG_DIR/top1.headers" | tr -d '\r') $(cut -c1-200 "$LOG_DIR/top1.json")"
cp "$LOG_DIR/top1.json" "$LOG_DIR/last.json"; TID="$(jval topup.id)"; TURL="$(jval redirectUrl)"
n="$(ownersql "select count(*) from operations where idempotency_key = '$TKEY'")"; [ "$n" = 1 ] && ok "one operation row for the two requests" || bad "$n operation rows for one key"
c="$(curl -s -o "$LOG_DIR/last.json" -w '%{http_code}' -c "$J2" -b "$J2" -X POST "$PUB/topups" -H "Origin: $ORIGIN" -H "x-csrf-token: $KTOK" -H "Idempotency-Key: $TKEY" -H 'content-type: application/json' -d "{\"pocketId\":\"$MAIN_ID\",\"amountMinor\":\"2000000\"}")"
[ "$c" = 409 ] && ok "the same key with another amount -> 409" || bad "reused key returned $c"

# paid: page -> button -> callback (no cookie) -> the app
curl -s "$TURL" | grep -q "$(basename "$TURL")/ok" && ok "the fake gateway page offers its four outcomes" || bad "no fake gateway page at the redirect URL"
CB="$(loc "$TURL/ok")"; echo "$CB" | grep -q '/psp/callback?Authority=.*Status=OK' && ok "paying sends the browser to the API's callback" || bad "unexpected callback address: $CB"
BACK="$(loc "$CB")"; [ "$BACK" = "$ORIGIN/topup/return?id=$TID" ] && ok "the callback needs no session and returns the browser to the app" || bad "callback redirected to '$BACK'"
s="$(tstatus "$TID")"; [ "$s" = succeeded ] && ok "the top-up succeeded after server-side verification" || bad "status after paying: $s"
grep -qiE 'cardHash|card_hash' "$LOG_DIR/last.json" && bad "the response carries the card hash" || ok "no card hash in the response"
( for _ in 1 2 3; do loc "$CB" >/dev/null & done; loc "${CB/Status=OK/Status=NOK}" >/dev/null; wait )   # the subshell waits for its own calls only
n="$(postings "$TID")"; [ "$n" = 1 ] && [ "$(tstatus "$TID")" = succeeded ] && ok "repeated callbacks credit exactly once" || bad "postings after repeated callbacks: $n"
[ "$(wtotal)" = "$((TOTAL0 + 1000000))" ] && ok "the wallet holds exactly the requested amount" || bad "wallet total $(wtotal), expected $((TOTAL0 + 1000000))"
curl -s -b "$J2" "$PUB/transactions" | grep -q '"type":"topup"' && ok "the top-up is in the customer's transactions" || bad "no topup transaction listed"
n="$(ownersql "select count(*) from topups where operation_id = '$TID' and fee_minor is not null and card_hash is not null and card_pan_masked like '%*%' and ref_id is not null")"
[ "$n" = 1 ] && ok "ref_id, masked card, card hash and fee are stored on the top-up" || bad "verification details missing on the top-up"

# cancel and a failure the browser reports as success
new_topup; loc "$(loc "$TURL/cancel")" >/dev/null
[ "$(tstatus "$TID")" = cancelled ] && [ "$(postings "$TID")" = 0 ] && ok "cancel: cancelled, nothing credited" || bad "cancel left $(tstatus "$TID")"
new_topup; CB="$(loc "$TURL/fail")"; echo "$CB" | grep -q 'Status=OK' && loc "$CB" >/dev/null
[ "$(tstatus "$TID")" = failed ] && [ "$(postings "$TID")" = 0 ] && ok "a claimed success that verification refuses credits nothing" || bad "fail left $(tstatus "$TID")"
# a paid one whose address says NOK
new_topup; CB="$(loc "$TURL/ok")"; loc "${CB/Status=OK/Status=NOK}" >/dev/null
[ "$(tstatus "$TID")" = succeeded ] && ok "the address's Status is not believed: a paid top-up with NOK is credited" || bad "paid+NOK left $(tstatus "$TID")"
# the bank is silent at first, and a browser that never comes back: both are the worker's
new_topup; PEND="$TID"; loc "$(loc "$TURL/pending")" >/dev/null
[ "$(tstatus "$PEND")" = pending ] && ok "a silent bank leaves the top-up pending" || bad "pending outcome left $(tstatus "$PEND")"
new_topup; LOST="$TID"; loc "$TURL/ok" >/dev/null
echo "  (waiting for the worker: up to 2 min)"
twait "$PEND" succeeded 100 && ok "the worker credits the pending top-up" || bad "pending top-up is still $(tstatus "$PEND")"
twait "$LOST" succeeded 100 && ok "the worker credits a payment whose browser never came back" || bad "abandoned-browser top-up is still $(tstatus "$LOST")"
[ "$(postings "$PEND")" = 1 ] && [ "$(postings "$LOST")" = 1 ] && ok "each was credited once" || bad "postings: $(postings "$PEND") and $(postings "$LOST")"

[ "$(wtotal)" = "$((TOTAL0 + 4000000))" ] && ok "four successful top-ups, four credits" || bad "wallet total $(wtotal), expected $((TOTAL0 + 4000000))"
CLEAR1="$(psp_clearing)"; [ "$((CLEAR0 - CLEAR1))" = 4000000 ] && ok "psp_clearing carries the other side" || bad "psp_clearing went $CLEAR0 -> $CLEAR1"
n="$(ownersql "select count(*) from (select transaction_id from ledger_entries e join accounts a on a.id = e.account_id group by transaction_id, a.asset_id having sum(e.amount) <> 0) x")"
[ "$n" = 0 ] && ok "every ledger transaction balances per asset" || bad "$n unbalanced transactions"
[ "$(loc "$PUB/psp/callback?Authority=Fnobody&Status=OK")" = "$ORIGIN/topup/return" ] && ok "an unknown payment id only sends the browser to the app" || bad "unknown authority was handled differently"
for act in operation.topup.create topup.succeeded topup.cancelled topup.failed; do
  n="$(ownersql "select count(*) from audit_log where action = '$act'")"; [ "${n:-0}" -ge 1 ] 2>/dev/null && ok "audit_log has $act" || bad "audit_log has no $act"
done
HASH="$(ownersql "select card_hash from topups where card_hash is not null limit 1")"
[ -n "$HASH" ] && ! grep -aqF "$HASH" "$LOG_DIR/server.log" && ok "no card hash in server.log" || bad "a card hash is in server.log (or none was stored)"
# The merchant id you may keep in .env must be nowhere in the repository or in these logs (it is not printed here).
MID="$(grep -E '^ZARINPAL_MERCHANT_ID=' "$ENVF" | cut -d= -f2- | tr -d '"'\''\r ')"
if [ -n "$MID" ] && [[ "$MID" != 00000000-* ]]; then
  ! git grep -qF -e "$MID" && ! grep -rqF -e "$MID" "$LOG_DIR" && ok "the .env merchant id is in no tracked file and no verify log" || bad "the .env merchant id appears in a tracked file or in .verify-logs"
fi
unset MID

# ---- 10g. The customer app (built Next output) in a real browser against the live public API (Phase 12)
step "10g. Customer app (next start on 3100) against the live API, in Chromium"
# playwright.app.config.ts starts `next start` itself from the build of section 7 (NEXT_PUBLIC_API_URL points at
# this server). The spec signs in with the code from server.log, checks the empty wallet and that the browser
# keeps nothing but HttpOnly cookies, creates and locks a pocket (step-up), verifies identity and a bank account,
# tops up through the fake gateway page (paid and cancelled), adds a passkey and signs in with it. It waits out two
# 60 s resend cooldowns.
if ss -ltn "sport = :3100" 2>/dev/null | grep -q LISTEN; then
  bad "port 3100 is still in use, so the customer-app browser check could not run"
else
  locked_before="$(ownersql "select count(*) from audit_log where action = 'pocket.locked'")"
  LIVE_SMS_LOG="$LOG_DIR/server.log" \
    check "customer app in a real browser (sign-in, empty wallet, HttpOnly cookie only, pocket, KYC, bank, top-up, step-up, passkey; about 3 min)" \
    $NOENV bash -c "cd client && npx playwright test -c playwright.app.config.ts"
  locked_after="$(ownersql "select count(*) from audit_log where action = 'pocket.locked'")"
  [ "$((locked_after - locked_before))" = 1 ] 2>/dev/null && ok "the lock made in the browser reached the server exactly once" || bad "pocket.locked rows went $locked_before -> $locked_after (expected +1)"
fi
# The built client must not carry the demo's sign-in shortcuts or keep anything in web storage
grep -rqF 'حساب قبلی دارم' client/.next/static 2>/dev/null && bad "the unproven legacy sign-in link is still in the client build" || ok "no unproven legacy sign-in link in the client build"

# ---- 10h. Support and users in the staff panel (Phase 13)
step "10h. Staff panel: find a customer, masked data, audited reveal, forced logout, transactions, cases"
CUST="$(ownersql "select id from users where phone_e164 = '$E2'")"          # the customer of 10e: verified, with a bank account
CBANK="$(ownersql "select id from bank_accounts where user_id = '$CUST' and deleted_at is null limit 1")"
[ -n "$CUST" ] && [ -n "$CBANK" ] && ok "the customer of section 10e is there for staff to look up" || bad "no customer/bank account from 10e (CUST='$CUST')"
TXREF="$( (cd backend && DATABASE_URL="$APP_URL" NODE_ENV=development npx --no-install tsx test/verify-fund.ts "$CUST" 2>"$LOG_DIR/verify-fund.log") | tail -1)"
echo "$TXREF" | grep -qE '^KF-[0-9A-Z]{10}$' && ok "posted a verification transaction through LedgerService as amin_app ($TXREF)" || bad "verify-fund failed (see .verify-logs/verify-fund.log)"
! (cd backend && DATABASE_URL="$APP_URL" NODE_ENV=production npx --no-install tsx test/verify-fund.ts "$CUST" >/dev/null 2>&1) \
  && ok "the funding helper refuses to run in production" || bad "verify-fund ran with NODE_ENV=production"

S_SUF="$(openssl rand -hex 4)"
S_ROOT="verify-p13-root-$S_SUF@example.org"; S_ROOT_PASS="$(openssl rand -hex 12)-Ee1"
STAFF_BOOTSTRAP_PASSWORD="$S_ROOT_PASS" check "staff:create-superadmin (account for the Phase 13 checks)" \
  npm run staff:create-superadmin -w amin-backend -- --login "$S_ROOT" --name "Verify Phase13" --password-from-env
# senrol <jar> <login> <password>: password, authenticator enrolment. Leaves the CSRF token in STOK, the secret in SSEC.
senrol() {
  local tok; tok="$(acsrf "$1")"
  acurl "$1" POST /admin/auth/login '{"login":"'"$2"'","password":"'"$3"'"}' "$tok" >/dev/null; tok="$(csrf_from < "$LOG_DIR/last.json")"
  acurl "$1" POST /admin/auth/enroll '{}' "$tok" >/dev/null; SSEC="$(jfield secret)"
  acurl "$1" POST /admin/auth/enroll/confirm '{"code":"'"$(totp_now "$SSEC")"'"}' "$tok" >/dev/null; STOK="$(csrf_from < "$LOG_DIR/last.json")"
}
senrol p13root "$S_ROOT" "$S_ROOT_PASS"; ROOT_TOK="$STOK"
# smember <jar> <role>: created through the API, enrolled, one-time password replaced. Sets M_LOGIN M_PASS M_SEC M_TOK.
smember() {
  M_LOGIN="verify-$1-$S_SUF@example.org"; local once; once="$(openssl rand -hex 12)-Ff2"; M_PASS="$(openssl rand -hex 12)-Gg3"
  local c; c="$(acurl p13root POST /admin/staff '{"login":"'"$M_LOGIN"'","fullName":"Verify '"$2"'","roleId":"'"$2"'","initialPassword":"'"$once"'"}' "$ROOT_TOK")"
  [ "$c" = 201 ] || bad "creating the $2 member returned $c: $(cat "$LOG_DIR/last.json")"
  senrol "$1" "$M_LOGIN" "$once"; M_SEC="$SSEC"; M_TOK="$STOK"
  c="$(acurl "$1" POST /admin/me/password '{"currentPassword":"'"$once"'","newPassword":"'"$M_PASS"'"}' "$M_TOK")"
  [ "$c" = 204 ] && ok "$2 member ready (enrolled, own password)" || bad "$2 password change returned $c: $(cat "$LOG_DIR/last.json")"
}
smember psup support;    SUP_LOGIN="$M_LOGIN"; SUP_PASS="$M_PASS"; SUP_SEC="$M_SEC"; SUP_TOK="$M_TOK"
smember pcom compliance; COM_LOGIN="$M_LOGIN"; COM_PASS="$M_PASS"; COM_SEC="$M_SEC"; COM_TOK="$M_TOK"
smember paud auditor;    AUD_TOK="$M_TOK"
last() { cat "$LOG_DIR/last.json"; }
leaks() { last | grep -qE "$PHONE2|98937$RND7|$NID|$IBAN_OWN"; }   # a full phone, national ID or IBAN in the last answer

# finding a customer
for pair in "mobile number:$PHONE2" "national ID:$NID" "user id:$CUST" "transaction reference:$TXREF"; do
  c="$(acurl psup GET "/admin/users?q=${pair#*:}")"
  [ "$c" = 200 ] && last | grep -q "\"id\":\"$CUST\"" && ! leaks && ok "support finds the customer by ${pair%%:*}, masked" || bad "search by ${pair%%:*} returned $c: $(last | cut -c1-300)"
done
last | grep -q "\"phoneMasked\":\"${PHONE2:0:4}•••${PHONE2: -4}\"" && ok "the phone is masked by the server" || bad "no masked phone: $(last | cut -c1-300)"
c="$(acurl psup GET "/admin/users/$CUST")"
[ "$c" = 200 ] && ! leaks && last | grep -q '"nationalIdMasked":"••••••' && last | grep -q "$TXREF" && last | grep -q '"activity":null' \
  && ok "support's user view: every value masked, transactions shown, no audit log" || bad "user view returned $c: $(last | cut -c1-400)"
grep -qi '^cache-control:.*no-store' "$LOG_DIR/last.headers" && ok "the user view is Cache-Control: no-store" || bad "the user view is cacheable"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$ADM/admin/users/$CUST")" = 401 ] && ok "the user view without a staff session -> 401" || bad "user view reachable without a session"
[ "$(curl -s -o /dev/null -w '%{http_code}' -b "$J2" "$ADM/admin/users/$CUST")" = 401 ] && ok "a customer's own cookie opens nothing on the admin port" || bad "a customer cookie was accepted by the admin API"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$PUB/admin/users/$CUST")" = 404 ] && ok "support routes are absent on the public port" || bad "public port answered /admin/users"

# reveals
reveal() { acurl "$1" POST "/admin/users/$CUST/reveal" "$2" "$3"; }
c="$(reveal psup '{"field":"phone","reason":"verification run"}' "$SUP_TOK")"
[ "$c" = 403 ] && [ "$(jfield code)" = FORBIDDEN ] && ! leaks && ok "support cannot reveal (403)" || bad "support reveal returned $c: $(last | cut -c1-200)"
c="$(reveal paud '{"field":"phone","reason":"verification run"}' "$AUD_TOK")"
[ "$c" = 403 ] && ! leaks && ok "the auditor can view but not reveal (403)" || bad "auditor reveal returned $c"
c="$(acurl paud GET "/admin/users/$CUST")"; [ "$c" = 200 ] && last | grep -q '"activity":\[' && ok "the auditor views the customer, audit log included" || bad "auditor view returned $c"
c="$(reveal pcom '{"field":"phone"}' "$COM_TOK")"; [ "$c" = 400 ] && ok "a reveal without a reason -> 400" || bad "reveal without reason returned $c"
for pair in "phone|$PHONE2|" "nationalId|$NID|" "iban|$IBAN_OWN|,\"bankAccountId\":\"$CBANK\""; do
  IFS='|' read -r field want extra <<<"$pair"
  c="$(reveal pcom "{\"field\":\"$field\",\"reason\":\"verification run $S_SUF\"$extra}" "$COM_TOK")"
  [ "$c" = 200 ] && [ "$(jfield value)" = "$want" ] && ok "compliance reveals $field with a reason" || bad "reveal $field returned $c"
done
n="$(ownersql "select count(*) from audit_log where action = 'pii.reveal' and target_id = '$CUST' and after->>'reason' = 'verification run $S_SUF'")"
[ "$n" = 3 ] && ok "each reveal is in audit_log with its reason ($n rows)" || bad "expected 3 pii.reveal rows, found $n"
n="$(ownersql "select count(*) from audit_log where actor_kind = 'staff' and (coalesce(after::text,'') || coalesce(before::text,'')) ~ '$PHONE2|$NID|$IBAN_OWN'")"
[ "$n" = 0 ] && ok "no revealed value is in audit_log" || bad "$n staff audit rows carry a revealed value"
n="$(ownersql "select count(*) from http_idempotency where scope like 'staff:%' and response_body::text ~ '$PHONE2|$NID|$IBAN_OWN'")"
[ "$n" = 0 ] && ok "no revealed value is stored for replay" || bad "$n idempotency rows carry a revealed value"
grep -aqE "$NID|$IBAN_OWN|q=$PHONE2" "$LOG_DIR/server.log" && bad "a revealed value or a search term is in server.log" || ok "no revealed value or search term in server.log"

# a transaction, both sides, read-only
c="$(acurl psup GET "/admin/transactions/$TXREF")"
[ "$c" = 200 ] && last | grep -q '"ownerKind":"system"' && last | grep -q '"amountMinor":"-1000"' && last | grep -q "\"userId\":\"$CUST\"" \
  && ok "support sees both sides of the posting" || bad "admin transaction returned $c: $(last | cut -c1-300)"
c="$(acurl psup GET /admin/transactions/KF-ZZZZZZZZZZ)"; [ "$c" = 404 ] && ok "an unknown reference -> 404" || bad "unknown ref returned $c"
c="$(kcall GET "/transactions/$TXREF")"; [ "$c" = 200 ] && ! grep -q system "$LOG_DIR/last.json" && ok "the customer sees their side of it only" || bad "customer transaction returned $c"

# cases
acurl psup GET /admin/me >/dev/null; SUP_ID="$(sed -n 's/^{"id":"\([^"]*\)".*/\1/p' "$LOG_DIR/last.json")"   # the member's id, not the session's
DKEY="$(uuid)"; DBODY="{\"userId\":\"$CUST\",\"transactionRef\":\"$TXREF\",\"category\":\"transaction\",\"subject\":\"verification case $S_SUF\"}"
for i in 1 2; do
  curl -s -D "$LOG_DIR/case$i.headers" -o "$LOG_DIR/case$i.json" -b "$(ajar psup)" -c "$(ajar psup)" -X POST "$ADM/admin/disputes" -H "Origin: $AORIGIN" -H "x-csrf-token: $SUP_TOK" \
    -H "Idempotency-Key: $DKEY" -H 'content-type: application/json' -d "$DBODY" >/dev/null
done
CASE="$(sed -n 's/.*"dispute":{"id":"\([^"]*\)".*/\1/p' "$LOG_DIR/case1.json")"
[ -n "$CASE" ] && grep -qi '^idempotent-replayed: true' "$LOG_DIR/case2.headers" && json_same "$LOG_DIR/case1.json" "$LOG_DIR/case2.json" && ok "a case is opened once; the same key replays it" || bad "opening a case: $(head -1 "$LOG_DIR/case1.headers" | tr -d '\r') $(cut -c1-200 "$LOG_DIR/case1.json")"
n="$(ownersql "select count(*) from disputes where subject = 'verification case $S_SUF'")"; [ "$n" = 1 ] && ok "only one case row exists" || bad "found $n cases"
c="$(acurl psup PUT "/admin/disputes/$CASE/assignee" "{\"assigneeId\":\"$SUP_ID\"}" "$SUP_TOK")"; [ "$c" = 200 ] && ok "support takes the case" || bad "assign returned $c: $(last | cut -c1-200)"
c="$(acurl psup POST "/admin/disputes/$CASE/status" '{"from":"open","to":"in_progress"}' "$SUP_TOK")"; [ "$c" = 200 ] && ok "case moved to in_progress" || bad "status change returned $c: $(last | cut -c1-200)"
c="$(acurl psup POST "/admin/disputes/$CASE/status" '{"from":"open","to":"resolved","note":"stale"}' "$SUP_TOK")"; [ "$c" = 409 ] && [ "$(jfield code)" = DISPUTE_STATE ] && ok "a stale page cannot move the case (409 DISPUTE_STATE)" || bad "stale change returned $c"
c="$(acurl psup POST "/admin/disputes/$CASE/status" '{"from":"in_progress","to":"resolved"}' "$SUP_TOK")"; [ "$c" = 400 ] && ok "closing without a note -> 400" || bad "close without note returned $c"
c="$(acurl psup POST "/admin/disputes/$CASE/status" '{"from":"in_progress","to":"resolved","note":"checked"}' "$SUP_TOK")"; [ "$c" = 200 ] && ok "case resolved with a note" || bad "resolve returned $c"
c="$(acurl paud GET "/admin/disputes/$CASE")"; [ "$c" = 200 ] && ok "the auditor reads the case" || bad "auditor case read returned $c"
c="$(acurl paud POST "/admin/disputes/$CASE/status" '{"from":"resolved","to":"in_progress","note":"no"}' "$AUD_TOK")"; [ "$c" = 403 ] && ok "the auditor cannot change a case (403)" || bad "auditor status change returned $c"
! ownersql "update dispute_events set body = 'x'" >/dev/null 2>&1 && ok "even the owner cannot rewrite case history (trigger)" || bad "dispute_events was updated"

# forced logout, across the two listeners through Redis
c="$(kcall GET /me)"; [ "$c" = 200 ] && ok "the customer's session is alive" || bad "the 10e customer session is gone ($c) before the forced logout"
c="$(acurl paud DELETE "/admin/users/$CUST/sessions" '{"reason":"verification run"}' "$AUD_TOK")"; [ "$c" = 403 ] && ok "the auditor cannot end sessions (403)" || bad "auditor revoke returned $c"
c="$(acurl psup DELETE "/admin/users/$CUST/sessions" "{\"reason\":\"verification run $S_SUF\"}" "$SUP_TOK")"
[ "$c" = 200 ] && last | grep -qE '"revoked":[1-9]' && ok "support signs the customer out everywhere" || bad "revoke returned $c: $(last | cut -c1-200)"
c="$(kcall GET /me)"; [ "$c" = 401 ] && ok "the customer's cookie stops working on the public port at once" || bad "customer session survived the forced logout ($c)"
n="$(ownersql "select count(*) from audit_log where action = 'user.sessions_revoked' and target_id = '$CUST' and after->>'reason' = 'verification run $S_SUF'")"
[ "$n" = 1 ] && ok "the forced logout is in audit_log with its reason" || bad "user.sessions_revoked rows: $n"
n="$(ownersql "select count(*) from audit_log where action = 'admin.request' and after->'params'->>'id' = '$CUST'")"
[ "${n:-0}" -ge 3 ] 2>/dev/null && ok "admin.request rows name whose record was read ($n)" || bad "admin.request rows do not name the customer ($n)"
pre="$(curl -si -X OPTIONS "$ADM/admin/users/$CUST/sessions" -H "Origin: $AORIGIN" -H 'Access-Control-Request-Method: DELETE' -H 'Access-Control-Request-Headers: x-csrf-token,idempotency-key,content-type')"
echo "$pre" | grep -qi '^access-control-allow-methods:.*DELETE' && ok "CORS (admin): DELETE is allowed" || bad "CORS (admin) does not allow DELETE"

# the same in a real browser against the built panel (admin/e2e-live/support.spec.ts)
if ss -ltn "sport = :3200" 2>/dev/null | grep -q LISTEN; then
  bad "port 3200 is still in use, so the staff-panel browser check could not run"
else
  ( cd admin && exec node ../node_modules/next/dist/bin/next start -p 3200 >"$LOG_DIR/admin-app-13.log" 2>&1 ) & echo $! >"$LOG_DIR/admin-app-13.pid"
  ADMAPP13="$(cat "$LOG_DIR/admin-app-13.pid")"; trap 'kill "$SRV" "$ADMAPP13" 2>/dev/null' EXIT
  for _ in $(seq 1 30); do curl -fs "http://localhost:3200/login" >/dev/null 2>&1 && break; sleep 1; done
  LIVE_SUPPORT_LOGIN="$SUP_LOGIN" LIVE_SUPPORT_PASSWORD="$SUP_PASS" LIVE_SUPPORT_SECRET="$SUP_SEC" \
  LIVE_COMPLIANCE_LOGIN="$COM_LOGIN" LIVE_COMPLIANCE_PASSWORD="$COM_PASS" LIVE_COMPLIANCE_SECRET="$COM_SEC" \
  LIVE_CUSTOMER_PHONE="$PHONE2" LIVE_TX_REF="$TXREF" LIVE_ADMIN_URL="http://localhost:3200" \
    check "staff panel in a real browser (find by phone, masked, transaction, reveal with a reason; about 1.5 min)" \
    bash -c "cd admin && npx playwright test -c playwright.live.config.ts support.spec.ts"
  kill "$ADMAPP13" 2>/dev/null; trap 'kill "$SRV" 2>/dev/null' EXIT
fi
if grep -aqE "$S_ROOT_PASS|$SUP_PASS|$COM_PASS|$SUP_SEC|$COM_SEC" "$LOG_DIR/server.log"; then bad "a Phase 13 staff password or secret is in server.log"; else ok "no Phase 13 staff secrets in server.log"; fi

kill "$SRV" 2>/dev/null
for _ in $(seq 1 30); do kill -0 "$SRV" 2>/dev/null || break; sleep 0.5; done
for _ in $(seq 1 30); do curl -s -o /dev/null "$PUB/health" || break; sleep 0.5; done
trap - EXIT

# 7. ADMIN_ALLOWED_CIDRS (restart with a range that excludes this machine)
( cd backend && DATABASE_URL="$APP_URL" NODE_ENV=development ADMIN_ALLOWED_CIDRS="203.0.113.0/24" exec node dist/main.js >"$LOG_DIR/server-cidr.log" 2>&1 ) & echo $! >"$LOG_DIR/server-cidr.pid"
SRV2="$(cat "$LOG_DIR/server-cidr.pid")"; trap 'kill "$SRV2" 2>/dev/null' EXIT
for _ in $(seq 1 30); do curl -fs "$PUB/health" >/dev/null 2>&1 && break; sleep 1; done
c="$(curl -s -o "$LOG_DIR/last.json" -w '%{http_code}' "$ADM/admin/csrf")"
[ "$c" = 403 ] && grep -q IP_NOT_ALLOWED "$LOG_DIR/last.json" && ok "ADMIN_ALLOWED_CIDRS: an address outside the range gets 403 IP_NOT_ALLOWED" || bad "ADMIN_ALLOWED_CIDRS did not block (got $c)"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$PUB/health")" = 200 ] && ok "the public port ignores ADMIN_ALLOWED_CIDRS" || bad "public port affected by ADMIN_ALLOWED_CIDRS"
kill "$SRV2" 2>/dev/null
for _ in $(seq 1 30); do kill -0 "$SRV2" 2>/dev/null || break; sleep 0.5; done
trap - EXIT
# DomainError lines are expected refusals (e.g. the 501 legacy-link check), not crashes
FATAL_LINES="$(grep -aiE 'fatal|unhandled' "$LOG_DIR/server.log" | grep -av '"type":"DomainError"' || true)"
if [ -n "$FATAL_LINES" ]; then bad "server log contains fatal/unhandled errors: $(echo "$FATAL_LINES" | head -3 | cut -c1-300 | tr '\n' '|')"; else ok "no fatal errors in server log"; fi

# ---------------------------------------------------------------- 11. repeat runs
if [ $QUICK -eq 0 ]; then
  step "11. Stability: clean Redis, repeated runs, timezones"
  rcli flushdb >/dev/null
  check "tests pass from empty Redis" npm test -w amin-backend
  for i in 1 2 3; do check "repeat run $i/3" npm test -w amin-backend || break; done
  TZ=UTC check "tests with TZ=UTC" npm test -w amin-backend
  TZ=Asia/Tehran check "tests with TZ=Asia/Tehran" npm test -w amin-backend
  step "11b. Linux portability"
  crlf="$(git ls-files --eol | grep -E 'w/crlf' | grep -E '\.(sh|sql|ts|json|yml)$' | head -5)"
  [ -z "$crlf" ] && ok "no CRLF in tracked source files" || warn "CRLF files: $crlf"
  check "format:check" npm run format:check
else
  step "11. Skipped (--quick)"
fi

# ---------------------------------------------------------------- summary
echo; echo "================ SUMMARY ================"
echo "${c_ok}PASS: ${#PASS[@]}${c_off}   ${c_warn}WARN: ${#WARN[@]}${c_off}   ${c_bad}FAIL: ${#FAIL[@]}${c_off}"
[ ${#WARN[@]} -gt 0 ] && { echo; echo "Warnings:"; printf ' - %s\n' "${WARN[@]}"; }
if [ ${#FAIL[@]} -gt 0 ]; then echo; echo "Failures:"; printf ' - %s\n' "${FAIL[@]}"; echo; echo "Logs: $LOG_DIR"; exit 1; fi
echo; echo "All checks passed. Logs: $LOG_DIR"