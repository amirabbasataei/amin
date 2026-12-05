-- Support and users in the staff panel (DEVELOPMENT_PLAN.md Phase 13).
--
-- * `disputes` and `dispute_events`: a customer's case, its status workflow and its history. Staff open and
--   work cases now; the customer side (opening, reading messages) arrives in Phase 24. A case is never
--   deleted, and its history is append-only: a correction is a further event.
-- * Two permissions are added to the matrix of section 6.3: `disputes.read` (support, auditor) so a
--   read-only role can follow cases without `disputes.manage`, and `users.sessions.revoke` (support,
--   compliance) so that forcing a customer to sign in again is not part of read access.

CREATE TABLE disputes (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- A short number staff can read out; the id stays the key.
  case_no            bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  user_id            uuid NOT NULL REFERENCES users (id),
  -- The transaction the case is about, if it is about one.
  transaction_ref    text REFERENCES ledger_transactions (ref),
  category           text NOT NULL CHECK (category IN ('transaction', 'account', 'identity', 'bank', 'other')),
  subject            text NOT NULL CHECK (length(subject) BETWEEN 3 AND 120),
  status             text NOT NULL DEFAULT 'open'
                       CHECK (status IN ('open', 'in_progress', 'waiting_customer', 'resolved', 'rejected')),
  assignee_id        uuid REFERENCES staff_users (id),
  -- Null when the customer opened the case themselves (Phase 24).
  opened_by_staff_id uuid REFERENCES staff_users (id),
  created_at         timestamptz NOT NULL,
  updated_at         timestamptz NOT NULL,
  closed_at          timestamptz,
  CONSTRAINT disputes_closed_matches_status
    CHECK ((closed_at IS NOT NULL) = (status IN ('resolved', 'rejected')))
);
CREATE INDEX disputes_created_idx ON disputes (created_at DESC, id DESC);
CREATE INDEX disputes_status_created_idx ON disputes (status, created_at DESC, id DESC);
CREATE INDEX disputes_assignee_idx ON disputes (assignee_id, created_at DESC) WHERE assignee_id IS NOT NULL;
CREATE INDEX disputes_user_idx ON disputes (user_id, created_at DESC);
CREATE INDEX disputes_transaction_idx ON disputes (transaction_ref) WHERE transaction_ref IS NOT NULL;

CREATE TABLE dispute_events (
  id          bigserial PRIMARY KEY,
  dispute_id  uuid NOT NULL REFERENCES disputes (id),
  at          timestamptz NOT NULL,
  actor_kind  text NOT NULL CHECK (actor_kind IN ('staff', 'user', 'system')),
  actor_id    uuid,
  kind        text NOT NULL CHECK (kind IN ('opened', 'status', 'assigned', 'note')),
  -- `internal` is for staff only; `customer` is a message the customer will see (Phase 24).
  visibility  text NOT NULL DEFAULT 'internal' CHECK (visibility IN ('internal', 'customer')),
  from_status text,
  to_status   text,
  -- The new assignee of an `assigned` event; null when the case was unassigned.
  assignee_id uuid REFERENCES staff_users (id),
  body        text CHECK (length(body) BETWEEN 1 AND 2000)
);
CREATE INDEX dispute_events_dispute_idx ON dispute_events (dispute_id, id);

CREATE FUNCTION forbid_dispute_history_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'dispute_events is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER dispute_events_append_only
  BEFORE UPDATE OR DELETE ON dispute_events
  FOR EACH ROW EXECUTE FUNCTION forbid_dispute_history_mutation();
CREATE TRIGGER dispute_events_no_truncate
  BEFORE TRUNCATE ON dispute_events FOR EACH STATEMENT EXECUTE FUNCTION forbid_dispute_history_mutation();

-- The staff transaction view finds the other postings of the same operation by the key prefix `op:<id>:`.
CREATE INDEX ledger_transactions_key_prefix_idx ON ledger_transactions (idempotency_key text_pattern_ops);
-- The staff user list pages customers newest first.
CREATE INDEX users_created_idx ON users (created_at DESC, id DESC);

INSERT INTO staff_role_permissions (role_id, permission) VALUES
  ('support',    'disputes.read'),
  ('auditor',    'disputes.read'),
  ('support',    'users.sessions.revoke'),
  ('compliance', 'users.sessions.revoke');

-- >>> amin_app grants
-- Re-run by `npm run grant:app-role` (it extracts this block), so keep it idempotent and self-contained.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'amin_app') THEN
    -- Never deleted. Whose case it is, what it is about and who opened it never change.
    GRANT SELECT, INSERT ON disputes TO amin_app;
    GRANT UPDATE (status, assignee_id, updated_at, closed_at) ON disputes TO amin_app;
    -- The history is read and appended to, nothing else.
    GRANT SELECT, INSERT ON dispute_events TO amin_app;
    GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO amin_app;
  END IF;
END
$$;
-- <<< amin_app grants
