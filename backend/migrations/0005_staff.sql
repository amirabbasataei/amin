-- Staff identity, roles and the audit of staff sessions (DEVELOPMENT_PLAN.md Phase 7, D3).
--
-- Staff are not customers: they have their own tables and never an `owners` row. Roles and their
-- permissions are catalog rows (the matrix of section 6.3): they are added here, never edited, so a
-- change to the matrix is a new migration. `amin_app` can read them but not change them.
--
-- Live session state (idle and absolute timeouts, the TOTP step, the re-auth window) is in the key-value
-- store like customer sessions; `staff_sessions` is the durable audit of who signed in from where.

CREATE TABLE staff_roles (
  id      text PRIMARY KEY CHECK (id ~ '^[a-z][a-z_]*$'),
  name_fa text NOT NULL,
  name_en text NOT NULL
);

CREATE TABLE staff_role_permissions (
  role_id    text NOT NULL REFERENCES staff_roles (id),
  permission text NOT NULL CHECK (permission ~ '^[a-z]+(\.[a-z]+)+$'),
  PRIMARY KEY (role_id, permission)
);

CREATE TABLE staff_users (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Lower-case sign-in name (an email address or a short handle), unique.
  login               text NOT NULL CHECK (login = lower(login) AND length(login) BETWEEN 3 AND 120),
  full_name           text NOT NULL CHECK (length(full_name) BETWEEN 1 AND 120),
  role_id             text NOT NULL REFERENCES staff_roles (id),
  status              text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  -- Argon2id, PHC string format (parameters and salt included).
  password_hash       text NOT NULL,
  -- True for an account whose password someone else chose: it must be replaced at first sign-in.
  must_change_password boolean NOT NULL DEFAULT true,
  -- AES-256-GCM sealed base32 secret (platform/crypto); null until the member enrols an authenticator.
  totp_secret_enc     text,
  totp_enrolled_at    timestamptz,
  -- Highest time step already accepted: a code is single use, so a replay of it is refused.
  totp_last_step      bigint,
  created_by          uuid REFERENCES staff_users (id),
  created_at          timestamptz NOT NULL,
  updated_at          timestamptz NOT NULL,
  CONSTRAINT staff_users_totp_all_or_none
    CHECK ((totp_secret_enc IS NULL) = (totp_enrolled_at IS NULL))
);
CREATE UNIQUE INDEX staff_users_login_key ON staff_users (login);
CREATE INDEX staff_users_role_idx ON staff_users (role_id);

-- Ten single-use recovery codes per member. Only a keyed hash is stored (the codes are 50 random bits
-- and shown once); `used_at` is set by an atomic UPDATE ... WHERE used_at IS NULL, so a code works once.
CREATE TABLE staff_recovery_codes (
  id         bigserial PRIMARY KEY,
  staff_id   uuid NOT NULL REFERENCES staff_users (id),
  code_hash  text NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL,
  UNIQUE (staff_id, code_hash)
);

-- One row per sign-in. `id` is the public session id (it stays the same when the partial session, which
-- only proved the password, is replaced by the TOTP-verified one). A session that simply times out has
-- no `ended_at`: its end is `created_at + 8 h` at the latest, or the last request in audit_log.
CREATE TABLE staff_sessions (
  id          uuid PRIMARY KEY,
  staff_id    uuid NOT NULL REFERENCES staff_users (id),
  created_at  timestamptz NOT NULL,
  verified_at timestamptz,
  ended_at    timestamptz,
  end_reason  text,
  ip          text,
  user_agent  text
);
CREATE INDEX staff_sessions_staff_idx ON staff_sessions (staff_id, created_at DESC);

-- Roles of section 6.3. The permission strings are the ones `@RequirePermission()` names; a test keeps
-- them in sync with src/staff/permissions.ts.
INSERT INTO staff_roles (id, name_fa, name_en) VALUES
  ('support',          'پشتیبانی',               'Support'),
  ('finance_maker',    'کارشناس مالی (ثبت‌کننده)', 'Finance maker'),
  ('finance_checker',  'ناظر مالی (تأییدکننده)',   'Finance checker'),
  ('compliance',       'انطباق',                 'Compliance'),
  ('compliance_lead',  'سرپرست انطباق',           'Compliance lead'),
  ('config_admin',     'مدیر پیکربندی',           'Configuration admin'),
  ('management',       'مدیریت',                 'Management'),
  ('auditor',          'حسابرس',                 'Auditor'),
  ('super_admin',      'مدیر سیستم',              'Super admin');

INSERT INTO staff_role_permissions (role_id, permission) VALUES
  ('support',         'users.read'),
  ('support',         'tx.read'),
  ('support',         'disputes.manage'),
  ('finance_maker',   'tx.read'),
  ('finance_maker',   'adjustments.request'),
  ('finance_maker',   'recon.run'),
  ('finance_maker',   'recon.resolve'),
  ('finance_checker', 'tx.read'),
  ('finance_checker', 'adjustments.approve'),
  ('compliance',      'users.read'),
  ('compliance',      'users.pii.reveal'),
  ('compliance',      'freeze.request'),
  ('compliance',      'alerts.manage'),
  ('compliance',      'audit.read'),
  ('compliance_lead', 'freeze.approve'),
  ('compliance_lead', 'audit.read'),
  ('config_admin',    'config.request'),
  ('management',      'config.approve'),
  ('management',      'reports.read'),
  -- Read-only on everything, including the audit log; never a reveal, request or approve permission.
  ('auditor',         'users.read'),
  ('auditor',         'tx.read'),
  ('auditor',         'audit.read'),
  ('auditor',         'reports.read'),
  ('super_admin',     'staff.manage');

-- >>> amin_app grants
-- Re-run by `npm run grant:app-role` (it extracts this block), so keep it idempotent and self-contained.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'amin_app') THEN
    -- The matrix is read-only to the API: a change is a migration.
    GRANT SELECT ON staff_roles, staff_role_permissions TO amin_app;
    -- Staff are disabled, never deleted (the audit log points at them).
    GRANT SELECT, INSERT, UPDATE ON staff_users TO amin_app;
    GRANT SELECT, INSERT, DELETE ON staff_recovery_codes TO amin_app;
    GRANT UPDATE (used_at) ON staff_recovery_codes TO amin_app;
    GRANT SELECT, INSERT ON staff_sessions TO amin_app;
    GRANT UPDATE (verified_at, ended_at, end_reason) ON staff_sessions TO amin_app;
    GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO amin_app;
  END IF;
END
$$;
-- <<< amin_app grants
