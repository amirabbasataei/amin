-- Double-entry ledger. All amounts are integers in the asset's minor unit.
-- numeric(78,0) holds any 256-bit value (e.g. 18-decimal crypto), unlike bigint.

CREATE TABLE accounts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- A "holding" in the client model: one row per (pocket, asset, state).
  pocket_id      text    NOT NULL,
  asset_id       text    NOT NULL,
  state          text    NOT NULL CHECK (state IN ('free','blocked','locked','pending','pledged','claimable')),
  -- System/counterparty accounts (bank, fees, treasury) may go negative; user accounts may not.
  allow_negative boolean NOT NULL DEFAULT false,
  balance        numeric(78,0) NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pocket_id, asset_id, state),
  CONSTRAINT accounts_non_negative CHECK (allow_negative OR balance >= 0)
);

CREATE TABLE ledger_transactions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key  text NOT NULL UNIQUE,
  -- Hash of the request body: the same key with a different body is a client bug.
  request_hash     text NOT NULL,
  type             text NOT NULL,
  meta             jsonb NOT NULL DEFAULT '{}',
  created_at       timestamptz NOT NULL DEFAULT now()
);

-- Append-only: signed amount, positive = credit to the account, negative = debit.
CREATE TABLE ledger_entries (
  id              bigserial PRIMARY KEY,
  transaction_id  uuid NOT NULL REFERENCES ledger_transactions(id),
  account_id      uuid NOT NULL REFERENCES accounts(id),
  amount          numeric(78,0) NOT NULL CHECK (amount <> 0)
);
CREATE INDEX ledger_entries_account_idx ON ledger_entries (account_id);
CREATE INDEX ledger_entries_tx_idx ON ledger_entries (transaction_id);

CREATE FUNCTION forbid_ledger_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'ledger rows are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION forbid_ledger_mutation();

CREATE TRIGGER ledger_transactions_append_only
  BEFORE UPDATE OR DELETE ON ledger_transactions
  FOR EACH ROW EXECUTE FUNCTION forbid_ledger_mutation();

-- Safety net behind the service check: for every transaction, entries must sum to zero per asset.
CREATE FUNCTION assert_transaction_balanced() RETURNS trigger AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM ledger_entries e
    JOIN accounts a ON a.id = e.account_id
    WHERE e.transaction_id = NEW.transaction_id
    GROUP BY a.asset_id
    HAVING SUM(e.amount) <> 0
  ) THEN
    RAISE EXCEPTION 'ledger transaction % is not balanced', NEW.transaction_id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER ledger_entries_balanced
  AFTER INSERT ON ledger_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION assert_transaction_balanced();
