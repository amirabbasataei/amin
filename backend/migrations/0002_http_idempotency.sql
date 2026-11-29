-- HTTP-level idempotency (DEVELOPMENT_PLAN.md section 5). Separate from ledger_transactions.idempotency_key:
-- this stores and replays the *response* of a mutation; ledger keys are derived from it later.
--
-- `scope` is the authenticated owner (user or staff id) once sessions exist (Phase 6/7), or 'anon' for
-- unauthenticated routes, so one caller can never replay another caller's response.
CREATE TABLE http_idempotency (
  scope           text        NOT NULL,
  key             uuid        NOT NULL,
  -- sha256 over method, path and canonical body: the same key with another request is a conflict.
  request_hash    text        NOT NULL,
  state           text        NOT NULL CHECK (state IN ('in_progress', 'completed')),
  response_status integer,
  response_body   jsonb,
  created_at      timestamptz NOT NULL,
  expires_at      timestamptz NOT NULL,
  PRIMARY KEY (scope, key),
  CONSTRAINT http_idempotency_completed_has_response
    CHECK (state = 'in_progress' OR response_status IS NOT NULL)
);

CREATE INDEX http_idempotency_expires_at_idx ON http_idempotency (expires_at);
