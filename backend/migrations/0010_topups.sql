-- Top-ups through a payment gateway (DEVELOPMENT_PLAN.md Phase 15). The business record is an `operations`
-- row of type `topup`; its status is the state machine:
--   created -> pending -> succeeded
--   created/pending -> cancelled | failed | expired   (not paid; a later successful verification still credits)
--   anything unpaid -> needs_review                   (automation stops; staff have to look)
-- `succeeded` means the ledger posting `op:<id>:settle` exists. Forward-only: never edit this file once applied.

CREATE TABLE topups (
  operation_id          uuid PRIMARY KEY REFERENCES operations(id),
  owner_id              uuid NOT NULL REFERENCES owners(id),
  user_id               uuid NOT NULL REFERENCES users(id),
  pocket_id             uuid NOT NULL,
  -- Rial minor units. This stored amount is what the gateway is asked to verify, never a value from a browser.
  amount_minor          numeric(78,0) NOT NULL CHECK (amount_minor > 0),
  psp                   text NOT NULL CHECK (psp IN ('fake', 'zarinpal')),
  -- Sandbox payments and real ones are never resolved through each other's gateway.
  psp_sandbox           boolean NOT NULL,
  -- The gateway's id of this payment (Zarinpal's `authority`); NULL until the gateway has answered.
  authority             text CHECK (length(authority) BETWEEN 1 AND 64),
  -- What verification reported. The card number only ever arrives and is stored masked.
  ref_id                text,
  card_pan_masked       text,
  card_hash             text,
  -- Stored for reconciliation (Phase 18); not posted to the ledger.
  fee_minor             numeric(78,0) CHECK (fee_minor >= 0),
  fee_type              text,
  ledger_transaction_id uuid UNIQUE REFERENCES ledger_transactions(id),
  verified_at           timestamptz,
  -- The gateway's last error code or status, and why staff are needed.
  last_psp_code         text,
  review_reason         text,
  -- The worker's schedule: NULL when nothing is left to ask the gateway.
  next_check_at         timestamptz,
  check_count           integer NOT NULL DEFAULT 0,
  expires_at            timestamptz NOT NULL,
  created_at            timestamptz NOT NULL,
  updated_at            timestamptz NOT NULL,
  -- The pocket must be the owner's own.
  FOREIGN KEY (pocket_id, owner_id) REFERENCES pockets(id, owner_id),
  CONSTRAINT topups_verified_has_posting CHECK ((ledger_transaction_id IS NULL) = (verified_at IS NULL))
);

-- The callback finds the payment by the gateway's id, so it must name one top-up.
CREATE UNIQUE INDEX topups_authority_key ON topups (psp, authority) WHERE authority IS NOT NULL;
CREATE INDEX topups_due_idx ON topups (next_check_at) WHERE next_check_at IS NOT NULL;
CREATE INDEX topups_recent_idx ON topups (created_at);
CREATE INDEX topups_owner_idx ON topups (owner_id, created_at DESC);

ALTER TABLE operations ADD CONSTRAINT operations_topup_status CHECK (
  type <> 'topup'
  OR status IN ('created', 'pending', 'succeeded', 'cancelled', 'failed', 'expired', 'needs_review')
);

-- >>> amin_app grants
-- Re-run by `npm run grant:app-role` (it extracts this block), so keep it idempotent and self-contained.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'amin_app') THEN
    -- Never deleted. Who pays, how much, into which pocket and through which gateway never change.
    GRANT SELECT, INSERT ON topups TO amin_app;
    GRANT UPDATE (authority, ref_id, card_pan_masked, card_hash, fee_minor, fee_type, ledger_transaction_id,
                  verified_at, last_psp_code, review_reason, next_check_at, check_count, expires_at,
                  created_at, updated_at) ON topups TO amin_app;
  END IF;
END
$$;
-- <<< amin_app grants
