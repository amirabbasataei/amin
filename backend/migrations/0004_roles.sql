-- The application's database role. The triggers already make the ledger and audit log append-only; this
-- adds the second lock: the role the API connects as has no UPDATE or DELETE on those tables at all.
--
-- Roles are cluster-wide, so every statement here is idempotent. The role is created NOLOGIN with no
-- password: the operator enables it once per environment (see backend/CLAUDE.md), so no secret lives in a
-- migration:
--   ALTER ROLE amin_app LOGIN PASSWORD '<from the secret store>';
-- Migrations keep running as the database owner (DATABASE_URL_MIGRATE, or DATABASE_URL when unset).
--
-- Creating a role needs CREATEROLE. If the migrating user lacks it and the role does not exist yet, this
-- migration warns and applies no grants (so a developer machine without a superuser can still migrate).
-- Create the role as a superuser (CREATE ROLE amin_app NOLOGIN;) and run `npm run grant:app-role`, which
-- re-runs this file. Production and CI must do so before the API connects as amin_app.
--
-- Every later migration that creates a table or sequence must GRANT to amin_app explicitly (and add the
-- statement here too, so `grant:app-role` stays complete); there are no default privileges on purpose,
-- so a forgotten grant fails loudly instead of silently over-granting.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'amin_app') THEN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolcreaterole)) THEN
      CREATE ROLE amin_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
    ELSE
      RAISE WARNING 'role amin_app does not exist and % cannot create it: no grants applied. As a superuser run CREATE ROLE amin_app NOLOGIN; then npm run grant:app-role.',
        current_user;
      RETURN;
    END IF;
  END IF;

  GRANT USAGE ON SCHEMA public TO amin_app;

  -- Append-only: read and insert, nothing else.
  GRANT SELECT, INSERT ON ledger_transactions, ledger_entries, audit_log TO amin_app;

  -- Balances are changed by LedgerService only; this is the one column the role may update on accounts.
  GRANT SELECT, INSERT ON accounts TO amin_app;
  GRANT UPDATE (balance) ON accounts TO amin_app;

  -- Versioned catalog: rows are added, never edited (a change is a new row with a later effective_from).
  GRANT SELECT, INSERT ON asset_rules, fee_schedules, kyc_limits TO amin_app;
  GRANT SELECT, INSERT ON assets TO amin_app;
  GRANT UPDATE (status, status_note) ON assets TO amin_app;
  GRANT SELECT, INSERT, UPDATE ON feature_flags TO amin_app;

  -- Mutable domain state.
  GRANT SELECT, INSERT, UPDATE ON owners, users, pockets, quotes, operations TO amin_app;
  GRANT SELECT, INSERT ON lots TO amin_app;
  GRANT SELECT, INSERT, UPDATE, DELETE ON http_idempotency TO amin_app;

  -- The outbox relay marks rows published; it never edits or deletes them.
  GRANT SELECT, INSERT ON outbox TO amin_app;
  GRANT UPDATE (published_at) ON outbox TO amin_app;

  GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO amin_app;
END
$$;
