-- Wallet and policy (DEVELOPMENT_PLAN.md Phase 11).
--
-- * `ledger_transactions.ref`: the customer-visible transaction reference (`KF-` + 10 characters from a
--   32-letter alphabet without 0/O/1/I/L lookalikes, drawn from a CSPRNG by LedgerService). Unique. Rows posted
--   before this migration keep a NULL ref (the column cannot be back-filled: the table is append-only).
-- * `operations.amount_rial_minor`: the rial value an operation counts for against the daily limits. Daily usage
--   is a SUM over the Tehran day of these rows, never a counter that has to be reset (section 4 of the plan).

ALTER TABLE ledger_transactions ADD COLUMN ref text;
-- NULLs are distinct, so old rows without a ref do not collide.
CREATE UNIQUE INDEX ledger_transactions_ref_key ON ledger_transactions (ref);
ALTER TABLE ledger_transactions
  ADD CONSTRAINT ledger_transactions_ref_format CHECK (ref IS NULL OR ref ~ '^KF-[0-9A-HJKMNP-TV-Z]{10}$');

ALTER TABLE operations
  ADD COLUMN amount_rial_minor numeric(78,0) CHECK (amount_rial_minor >= 0);

-- A customer's pockets are listed and checked by owner; the code is unique per owner already.
-- (pockets_owner_idx exists from 0003.)

-- The wallet view reads accounts by owner and the transaction list walks entries by account.
CREATE INDEX IF NOT EXISTS accounts_owner_pocket_idx ON accounts (owner_id, pocket_id);

-- >>> amin_app grants
-- Nothing new to grant: the new columns sit on tables the role already has (ledger_transactions: SELECT, INSERT;
-- operations and pockets: SELECT, INSERT, UPDATE). Kept as a marker so `grant:app-role` stays complete.
-- <<< amin_app grants
