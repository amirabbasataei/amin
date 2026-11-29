-- Domain schema (DEVELOPMENT_PLAN.md section 4, Phase 5): ownership, catalog, operations, audit, outbox,
-- and the ledger's new account identity. Forward-only: never edit this file once it has been applied.
--
-- Money columns are numeric(78,0) minor units, like the ledger. Catalog rows are added, never edited in
-- place (a change is a new row with a later effective_from).

-- ---------------------------------------------------------------------------------------------
-- Ownership
-- ---------------------------------------------------------------------------------------------

-- Everything that can hold money has an owner: a customer, an organisation, or the platform itself.
CREATE TABLE owners (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind       text NOT NULL CHECK (kind IN ('user', 'org', 'system')),
  -- users.id or orgs.id; NULL for the single system owner.
  ref_id     uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT owners_ref_matches_kind CHECK ((kind = 'system') = (ref_id IS NULL)),
  CONSTRAINT owners_kind_ref_key UNIQUE (kind, ref_id)
);
-- UNIQUE (kind, ref_id) does not stop a second system owner (NULLs are distinct), so enforce it here.
CREATE UNIQUE INDEX owners_single_system_idx ON owners ((true)) WHERE kind = 'system';

-- Minimal on purpose: identity (OTP, sessions, KYC, national id) arrives in Phases 6 and 10.
CREATE TABLE users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164      text NOT NULL UNIQUE,
  full_name       text,
  kyc_level       smallint NOT NULL DEFAULT 1 CHECK (kyc_level BETWEEN 1 AND 3),
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'closed')),
  legacy_amian_id text UNIQUE,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------------------------
-- Catalog (versioned config)
-- ---------------------------------------------------------------------------------------------

CREATE TABLE assets (
  id              text PRIMARY KEY,
  kind            text NOT NULL CHECK (kind IN
                    ('rial', 'usd', 'amian', 'qatreh', 'gold', 'fund', 'crypto', 'collateral', 'stable')),
  product         text NOT NULL CHECK (product IN ('kif', 'amian', 'qatreh', 'gold')),
  name            text NOT NULL,
  short_name      text NOT NULL,
  unit            text NOT NULL,
  -- Digits after the decimal point of one display unit; minor units = amount * 10^decimals.
  decimals        smallint NOT NULL CHECK (decimals BETWEEN 0 AND 18),
  counts_in_total boolean NOT NULL DEFAULT true,
  status          text NOT NULL CHECK (status IN ('live', 'soon', 'disabled')),
  status_note     text,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE asset_rules (
  id             bigserial PRIMARY KEY,
  asset_id       text NOT NULL REFERENCES assets(id),
  transferable   boolean NOT NULL,
  withdrawable   boolean NOT NULL,
  convert_to     text[] NOT NULL DEFAULT '{}',
  lock_days      integer NOT NULL DEFAULT 0 CHECK (lock_days >= 0),
  min_kyc        smallint NOT NULL CHECK (min_kyc BETWEEN 1 AND 3),
  no_withdraw_reason text,
  -- True while the numbers are the demo's guesses and have not been signed off.
  placeholder    boolean NOT NULL DEFAULT false,
  effective_from timestamptz NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (asset_id, effective_from)
);

CREATE TABLE fee_schedules (
  id             bigserial PRIMARY KEY,
  operation      text NOT NULL,
  -- NULL = the default for every asset that has no row of its own.
  asset_id       text REFERENCES assets(id),
  pct_bp         integer NOT NULL DEFAULT 0 CHECK (pct_bp >= 0),
  fixed_minor    numeric(78,0) NOT NULL DEFAULT 0 CHECK (fixed_minor >= 0),
  min_minor      numeric(78,0) CHECK (min_minor >= 0),
  max_minor      numeric(78,0) CHECK (max_minor >= 0),
  placeholder    boolean NOT NULL DEFAULT false,
  effective_from timestamptz NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX fee_schedules_version_idx
  ON fee_schedules (operation, asset_id, effective_from) NULLS NOT DISTINCT;

CREATE TABLE kyc_limits (
  id                   bigserial PRIMARY KEY,
  level                smallint NOT NULL CHECK (level BETWEEN 1 AND 3),
  -- Rial minor units. per_tx is optional: the demo only had a daily transaction limit.
  per_tx_minor         numeric(78,0) CHECK (per_tx_minor >= 0),
  daily_tx_minor       numeric(78,0) NOT NULL CHECK (daily_tx_minor >= 0),
  daily_withdraw_minor numeric(78,0) NOT NULL CHECK (daily_withdraw_minor >= 0),
  placeholder          boolean NOT NULL DEFAULT false,
  effective_from       timestamptz NOT NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (level, effective_from)
);

-- Product outages (e.g. 'amian.down') replace the demo scenarios.
CREATE TABLE feature_flags (
  key        text PRIMARY KEY,
  enabled    boolean NOT NULL DEFAULT false,
  note       text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------------------------
-- Pockets, quotes, operations, lots
-- ---------------------------------------------------------------------------------------------

CREATE TABLE pockets (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      uuid NOT NULL REFERENCES owners(id),
  -- 'system' is the customer's main pocket (the client's PocketType), not a platform account.
  kind          text NOT NULL CHECK (kind IN ('system', 'goal', 'org')),
  -- Stable name for pockets code refers to: 'main' for a customer, 'psp_clearing' etc. for the platform.
  code          text,
  product       text NOT NULL CHECK (product IN ('kif', 'amian', 'qatreh', 'gold')),
  name          text NOT NULL,
  color         text,
  icon          text,
  goal_minor    numeric(78,0) CHECK (goal_minor > 0),
  locked_until  timestamptz,
  chain_addresses jsonb NOT NULL DEFAULT '[]',
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, code),
  -- Lets accounts carry owner_id and still be forced to agree with their pocket.
  UNIQUE (id, owner_id)
);
CREATE INDEX pockets_owner_idx ON pockets (owner_id);

-- Single-use price quotes. This is only the shell; Phase 16 adds rates, fees and the endpoints.
CREATE TABLE quotes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id       uuid NOT NULL REFERENCES owners(id),
  operation      text NOT NULL,
  params_hash    text NOT NULL,
  rate           text,
  fee_minor      numeric(78,0) CHECK (fee_minor >= 0),
  receive_minor  numeric(78,0) CHECK (receive_minor >= 0),
  expires_at     timestamptz NOT NULL,
  consumed_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX quotes_owner_idx ON quotes (owner_id);

CREATE TABLE operations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id        uuid NOT NULL REFERENCES owners(id),
  type            text NOT NULL,
  status          text NOT NULL,
  idempotency_key uuid NOT NULL,
  quote_id        uuid REFERENCES quotes(id),
  request         jsonb NOT NULL DEFAULT '{}',
  result          jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, idempotency_key)
);
CREATE INDEX operations_owner_created_idx ON operations (owner_id, created_at DESC);
-- Daily limits sum operations per owner over a Tehran day; keep that query on an index.
CREATE INDEX operations_owner_type_created_idx ON operations (owner_id, type, created_at);

-- A locked position (Amian token, fund unit) that unlocks on its own date. Each lot is its own account.
CREATE TABLE lots (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  unlock_at           timestamptz NOT NULL,
  source_operation_id uuid REFERENCES operations(id),
  created_at          timestamptz NOT NULL DEFAULT now()
);
-- One lot per (unlock date, source operation); NULL sources count as equal.
CREATE UNIQUE INDEX lots_unlock_source_idx
  ON lots (unlock_at, source_operation_id) NULLS NOT DISTINCT;

-- ---------------------------------------------------------------------------------------------
-- Ledger v2: accounts belong to a pocket (and so to an owner) and may sit in a lot
-- ---------------------------------------------------------------------------------------------

-- Existing accounts only have a free-text pocket id. Keep them valid by moving each distinct text id to a
-- pocket of the system owner (it is kept in legacy_pocket_ref for traceability). A fresh database has none.
ALTER TABLE accounts RENAME COLUMN pocket_id TO legacy_pocket_ref;
ALTER TABLE accounts ALTER COLUMN legacy_pocket_ref DROP NOT NULL;
ALTER TABLE accounts DROP CONSTRAINT accounts_pocket_id_asset_id_state_key;

INSERT INTO owners (kind) SELECT 'system' WHERE EXISTS (SELECT 1 FROM accounts);

ALTER TABLE accounts
  ADD COLUMN owner_id  uuid,
  ADD COLUMN pocket_id uuid,
  ADD COLUMN lot_id    uuid REFERENCES lots(id),
  ADD COLUMN kind      text NOT NULL DEFAULT 'customer' CHECK (kind IN ('customer', 'system'));

INSERT INTO pockets (owner_id, kind, code, product, name)
SELECT (SELECT id FROM owners WHERE kind = 'system'), 'goal', 'legacy:' || legacy_pocket_ref, 'kif', legacy_pocket_ref
FROM (SELECT DISTINCT legacy_pocket_ref FROM accounts) legacy;

UPDATE accounts a
SET pocket_id = p.id, owner_id = p.owner_id, kind = 'system'
FROM pockets p
WHERE p.code = 'legacy:' || a.legacy_pocket_ref;

ALTER TABLE accounts
  ALTER COLUMN owner_id SET NOT NULL,
  ALTER COLUMN pocket_id SET NOT NULL,
  ADD CONSTRAINT accounts_owner_fk FOREIGN KEY (owner_id) REFERENCES owners(id),
  -- The account's owner must be its pocket's owner.
  ADD CONSTRAINT accounts_pocket_owner_fk FOREIGN KEY (pocket_id, owner_id) REFERENCES pockets(id, owner_id),
  -- NOT VALID: new rows must name a catalog asset; rows from before the catalog existed are left alone.
  ADD CONSTRAINT accounts_asset_fk FOREIGN KEY (asset_id) REFERENCES assets(id) NOT VALID,
  -- NULLS NOT DISTINCT: a pocket has one account per (asset, state) outside any lot, and one per lot.
  ADD CONSTRAINT accounts_identity_key UNIQUE NULLS NOT DISTINCT (pocket_id, asset_id, state, lot_id);
CREATE INDEX accounts_owner_idx ON accounts (owner_id);

-- A transaction may be reversed at most once, enforced by the database.
ALTER TABLE ledger_transactions
  ADD COLUMN reverses_id uuid UNIQUE REFERENCES ledger_transactions(id);

-- TRUNCATE skips row triggers, so block it explicitly on the append-only tables.
CREATE FUNCTION forbid_append_only_truncate() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_entries_no_truncate
  BEFORE TRUNCATE ON ledger_entries FOR EACH STATEMENT EXECUTE FUNCTION forbid_append_only_truncate();
CREATE TRIGGER ledger_transactions_no_truncate
  BEFORE TRUNCATE ON ledger_transactions FOR EACH STATEMENT EXECUTE FUNCTION forbid_append_only_truncate();

-- ---------------------------------------------------------------------------------------------
-- Audit log: append-only and hash-chained
-- ---------------------------------------------------------------------------------------------

CREATE TABLE audit_log (
  seq         bigserial PRIMARY KEY,
  at          timestamptz NOT NULL,
  actor_kind  text NOT NULL CHECK (actor_kind IN ('user', 'staff', 'system')),
  actor_id    text,
  action      text NOT NULL,
  target_kind text,
  target_id   text,
  -- PII-redacted by AuditService before they get here.
  before      jsonb,
  after       jsonb,
  ip          text,
  user_agent  text,
  request_id  text,
  -- sha256 over the previous row's hash and this row's canonical content (see AuditService).
  prev_hash   text NOT NULL,
  hash        text NOT NULL UNIQUE
);
CREATE INDEX audit_log_target_idx ON audit_log (target_kind, target_id);
CREATE INDEX audit_log_actor_idx ON audit_log (actor_kind, actor_id);

CREATE FUNCTION forbid_audit_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION forbid_audit_mutation();
CREATE TRIGGER audit_log_no_truncate
  BEFORE TRUNCATE ON audit_log FOR EACH STATEMENT EXECUTE FUNCTION forbid_audit_mutation();

-- ---------------------------------------------------------------------------------------------
-- Outbox: side effects are enqueued in the money transaction and published after commit
-- ---------------------------------------------------------------------------------------------

CREATE TABLE outbox (
  id           bigserial PRIMARY KEY,
  topic        text NOT NULL,
  payload      jsonb NOT NULL,
  created_at   timestamptz NOT NULL,
  published_at timestamptz
);
CREATE INDEX outbox_unpublished_idx ON outbox (id) WHERE published_at IS NULL;
