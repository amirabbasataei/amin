import { z } from "zod";
import { PASSWORD } from "./staff.config";
import { ROLE_IDS } from "./permissions";

/** A password as typed: length is checked here, the rest by the policy (`PASSWORD_POLICY`). */
const passwordField = z
  .string()
  .min(1)
  .max(PASSWORD.maxLength * 4);

const loginField = z
  .string()
  .trim()
  .min(3)
  .max(120)
  .transform((v) => v.toLowerCase());

/** A 6-digit authenticator code (Persian digits allowed) or a recovery code. */
const secondFactorField = z.string().trim().min(6).max(24);

export const loginBody = z.object({ login: loginField, password: passwordField });
export const codeBody = z.object({ code: secondFactorField });

export const nextStep = z.enum(["totp", "enroll"]);
export const loginResponse = z.object({
  next: nextStep.describe(
    "`totp`: send the code to /admin/auth/totp. `enroll`: set up the authenticator first.",
  ),
  mustChangePassword: z.boolean(),
  csrfToken: z.string().describe("The CSRF token for the new session: use it from now on."),
});

export const totpResponse = z.object({
  mustChangePassword: z.boolean(),
  recoveryCodesLeft: z.number().int(),
  csrfToken: z.string().describe("The CSRF token for the verified session."),
});

export const enrollResponse = z.object({
  secret: z.string().describe("Base32 secret for manual entry. Shown once; never log it."),
  otpauthUri: z
    .string()
    .describe(
      "`otpauth://` URI for the QR code (render it in the browser, never via a third party).",
    ),
});

export const enrollConfirmResponse = z.object({
  recoveryCodes: z
    .array(z.string())
    .describe("Ten single-use codes, shown once. Store them offline."),
  mustChangePassword: z.boolean(),
  csrfToken: z.string(),
});

export const recoveryCodesResponse = z.object({ recoveryCodes: z.array(z.string()) });

export const roleView = z.object({
  id: z.string(),
  nameFa: z.string(),
  nameEn: z.string(),
  permissions: z.array(z.string()),
});
export const rolesResponse = z.object({ roles: z.array(roleView) });

export const meResponse = z.object({
  id: z.uuid(),
  login: z.string(),
  fullName: z.string(),
  roleId: z.string(),
  permissions: z.array(z.string()),
  mustChangePassword: z.boolean(),
  session: z.object({
    id: z.uuid(),
    startedAt: z.string().describe("ISO 8601, UTC"),
    absoluteExpiresAt: z.string().describe("ISO 8601, UTC: the session ends then however active"),
    idleTimeoutSeconds: z.number().int(),
    reauthSecondsLeft: z.number().int().describe("0 when a sensitive action needs a fresh code"),
  }),
});

export const changePasswordBody = z.object({
  currentPassword: passwordField,
  newPassword: passwordField,
});

export const staffView = z.object({
  id: z.uuid(),
  login: z.string(),
  fullName: z.string(),
  roleId: z.string(),
  status: z.enum(["active", "disabled"]),
  mustChangePassword: z.boolean(),
  totpEnrolled: z.boolean(),
  createdAt: z.string(),
});
export type StaffView = z.infer<typeof staffView>;
export const staffListResponse = z.object({ staff: z.array(staffView) });

export const staffParams = z.object({ id: z.uuid() });

export const createStaffBody = z.object({
  login: loginField,
  fullName: z.string().trim().min(1).max(120),
  roleId: z.enum(ROLE_IDS),
  initialPassword: passwordField.describe(
    "One-time password; the member must replace it at first sign-in.",
  ),
});

export const updateStaffBody = z
  .object({
    fullName: z.string().trim().min(1).max(120).optional(),
    status: z.enum(["active", "disabled"]).optional(),
  })
  .refine((v) => v.fullName !== undefined || v.status !== undefined, "Nothing to change");

export const changeRoleBody = z.object({ roleId: z.enum(ROLE_IDS) });
export const resetPasswordBody = z.object({ newPassword: passwordField });
