-- Customer passkeys (DEVELOPMENT_PLAN.md Phase 9, audit A7/A8).
--
-- One row per registered WebAuthn credential. The server keeps the public key and a signature counter;
-- the private key never leaves the customer's device. A credential is revoked, never deleted, so the
-- audit log keeps pointing at a row that exists. `credential_id` stays unique after a revoke, so a
-- revoked credential cannot be registered again by accident.

CREATE TABLE passkeys (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users (id),
  -- base64url, as the browser reports it.
  credential_id text NOT NULL CHECK (length(credential_id) BETWEEN 16 AND 1024),
  -- COSE public key.
  public_key    bytea NOT NULL,
  -- Highest signature counter seen. Synced passkeys report 0 forever; that is accepted, a counter that
  -- goes backwards (a cloned authenticator) is refused by the verifier.
  counter       bigint NOT NULL DEFAULT 0 CHECK (counter >= 0),
  transports    text[] NOT NULL DEFAULT '{}',
  device_type   text NOT NULL CHECK (device_type IN ('singleDevice', 'multiDevice')),
  backed_up     boolean NOT NULL,
  -- A label the customer sees in the list ("iPhone"), derived server-side; never trusted for anything.
  name          text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  created_at    timestamptz NOT NULL,
  last_used_at  timestamptz,
  revoked_at    timestamptz
);
CREATE UNIQUE INDEX passkeys_credential_id_key ON passkeys (credential_id);
CREATE INDEX passkeys_user_live_idx ON passkeys (user_id) WHERE revoked_at IS NULL;

-- >>> amin_app grants
-- Re-run by `npm run grant:app-role` (it extracts this block), so keep it idempotent and self-contained.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'amin_app') THEN
    -- Never deleted: a revoke sets revoked_at. The key, the credential id and the owner never change.
    GRANT SELECT, INSERT ON passkeys TO amin_app;
    GRANT UPDATE (counter, backed_up, last_used_at, revoked_at, name) ON passkeys TO amin_app;
    GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO amin_app;
  END IF;
END
$$;
-- <<< amin_app grants
