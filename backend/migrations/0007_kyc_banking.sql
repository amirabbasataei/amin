-- KYC and bank accounts (DEVELOPMENT_PLAN.md Phase 10, audit A11-A13).
--
-- * `users.kyc_level` gets a level 0 ("signed in with a one-time code, identity not verified yet") and new
--   accounts start there. Level 1 is reached only through the identity check (national ID + Shahkar match).
--   Existing rows keep their level.
-- * The national ID is stored sealed (AES-256-GCM, `users.national_id_enc`) plus a keyed hash for lookup and
--   uniqueness (`national_id_hash`): one national ID belongs to one account.
-- * `kyc_cases`: one row per verification attempt (level 1 is decided at once, levels 2 and 3 are provider
--   cases decided later by a webhook or the poller).
-- * `bank_accounts`: only accounts whose owner matched the verified name are ever stored.

ALTER TABLE users DROP CONSTRAINT users_kyc_level_check;
ALTER TABLE users ADD CONSTRAINT users_kyc_level_check CHECK (kyc_level BETWEEN 0 AND 3);
ALTER TABLE users ALTER COLUMN kyc_level SET DEFAULT 0;

ALTER TABLE users
  ADD COLUMN first_name           text,
  ADD COLUMN last_name            text,
  ADD COLUMN national_id_hash     text UNIQUE,
  ADD COLUMN national_id_enc      text,
  ADD COLUMN identity_verified_at timestamptz,
  ADD CONSTRAINT users_identity_all_or_nothing CHECK (
    (national_id_hash IS NULL) = (national_id_enc IS NULL)
    AND (national_id_hash IS NULL) = (identity_verified_at IS NULL)
  );

CREATE TABLE kyc_cases (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users (id),
  level        smallint NOT NULL CHECK (level BETWEEN 1 AND 3),
  provider     text NOT NULL,
  -- The provider's own id for the case; null until the provider has accepted it.
  provider_ref text,
  -- Where the customer finishes the provider's hosted check (documents, liveness); null when none is needed.
  redirect_url text,
  status      text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'expired')),
  -- A short machine code for a rejection (never free text from a person).
  reason_code  text,
  -- The provider's payload, sealed: it can hold names, dates of birth and document numbers.
  result_enc   text,
  created_at   timestamptz NOT NULL,
  updated_at   timestamptz NOT NULL,
  decided_at   timestamptz
);
-- At most one open case per user and level: a second "start" while one is waiting is a conflict.
CREATE UNIQUE INDEX kyc_cases_one_open_idx ON kyc_cases (user_id, level) WHERE status = 'pending';
CREATE UNIQUE INDEX kyc_cases_provider_ref_idx ON kyc_cases (provider, provider_ref) WHERE provider_ref IS NOT NULL;
CREATE INDEX kyc_cases_user_idx ON kyc_cases (user_id, created_at DESC);
CREATE INDEX kyc_cases_pending_idx ON kyc_cases (created_at) WHERE status = 'pending';

CREATE TABLE bank_accounts (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              uuid NOT NULL REFERENCES users (id),
  -- Upper-case, no spaces: IR + 24 digits.
  iban                 text NOT NULL CHECK (iban ~ '^IR[0-9]{24}$'),
  bank_code            text NOT NULL CHECK (bank_code ~ '^[0-9]{3}$'),
  bank_name            text NOT NULL,
  -- What the inquiry returned, kept so a dispute can show what was compared.
  owner_name_inquiry   text NOT NULL,
  match_status         text NOT NULL CHECK (match_status = 'matched'),
  verified_at          timestamptz NOT NULL,
  created_at           timestamptz NOT NULL,
  deleted_at           timestamptz
);
-- A customer cannot hold the same live IBAN twice; the same IBAN may be on two customers' lists only if
-- both matched it (joint accounts), which the owner-name check makes rare but not impossible.
CREATE UNIQUE INDEX bank_accounts_user_iban_live_idx ON bank_accounts (user_id, iban) WHERE deleted_at IS NULL;
CREATE INDEX bank_accounts_user_idx ON bank_accounts (user_id, created_at) WHERE deleted_at IS NULL;

-- >>> amin_app grants
-- Re-run by `npm run grant:app-role` (it extracts this block), so keep it idempotent and self-contained.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'amin_app') THEN
    GRANT SELECT, INSERT ON kyc_cases TO amin_app;
    GRANT UPDATE (provider_ref, redirect_url, status, reason_code, result_enc, updated_at, decided_at) ON kyc_cases TO amin_app;
    -- Never deleted: removing an account sets deleted_at. The IBAN, owner and inquiry result never change.
    GRANT SELECT, INSERT ON bank_accounts TO amin_app;
    GRANT UPDATE (deleted_at) ON bank_accounts TO amin_app;
    GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO amin_app;
  END IF;
END
$$;
-- <<< amin_app grants
