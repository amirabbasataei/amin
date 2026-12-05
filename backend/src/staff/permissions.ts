/**
 * Every permission a staff role can hold (DEVELOPMENT_PLAN.md section 6.3). Which role holds which is data
 * (`staff_role_permissions`, seeded by migrations 0005 and 0009); this list is what `@RequirePermission()` may
 * name, and a test checks the two agree. `migration.manage` and `orgs.verify` are unassigned until Phases 26
 * and 28.
 */
export const PERMISSIONS = [
  "users.read",
  "users.pii.reveal",
  "users.sessions.revoke",
  "tx.read",
  "disputes.read",
  "disputes.manage",
  "adjustments.request",
  "adjustments.approve",
  "freeze.request",
  "freeze.approve",
  "alerts.manage",
  "config.request",
  "config.approve",
  "recon.run",
  "recon.resolve",
  "audit.read",
  "reports.read",
  "staff.manage",
  "migration.manage",
  "orgs.verify",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_IDS = [
  "support",
  "finance_maker",
  "finance_checker",
  "compliance",
  "compliance_lead",
  "config_admin",
  "management",
  "auditor",
  "super_admin",
] as const;

export type RoleId = (typeof ROLE_IDS)[number];
