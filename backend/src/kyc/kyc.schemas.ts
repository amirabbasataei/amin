import { z } from "zod";
import { normalizeIban } from "../banking/iban";
import { normalizeNationalId } from "./national-id";

/** A national ID as typed (Persian digits, spaces allowed); the handler receives ten ASCII digits. */
export const nationalIdField = z
  .string()
  .max(32)
  .transform((value, ctx) => {
    const id = normalizeNationalId(value);
    if (!id) {
      ctx.issues.push({ code: "custom", message: "The national ID is ten digits", input: value });
      return z.NEVER;
    }
    return id;
  });

/** Jalali birth date. Months 1-6 have 31 days, 7-11 have 30, and 12 has 29 or 30. */
export const jalaliBirthDate = z
  .object({
    year: z.number().int().min(1300).max(1420),
    month: z.number().int().min(1).max(12),
    day: z.number().int().min(1).max(31),
  })
  .refine((d) => d.day <= (d.month <= 6 ? 31 : 30), {
    message: "This month does not have that many days",
    path: ["day"],
  });

export const identityBody = z.object({ nationalId: nationalIdField, birthDate: jalaliBirthDate });

export const kycLevelField = z.number().int().min(0).max(3);

export const kycCaseView = z.object({
  id: z.uuid(),
  level: z.number().int().min(1).max(3),
  status: z.enum(["pending", "approved", "rejected", "expired"]),
  reasonCode: z.string().nullable().describe("Machine code for a rejection, e.g. MOBILE_MISMATCH"),
  redirectUrl: z
    .string()
    .nullable()
    .describe("Where to finish the provider's hosted check; null when nothing more is needed"),
  createdAt: z.string().describe("ISO 8601, UTC"),
  decidedAt: z.string().nullable(),
});

export const kycStatusResponse = z.object({
  level: kycLevelField,
  identity: z.object({
    verified: z.boolean(),
    nationalId: z.string().nullable().describe("Masked, e.g. ******1234"),
    firstName: z.string().nullable(),
    lastName: z.string().nullable(),
  }),
  nextLevel: z.number().int().min(1).max(3).nullable(),
  canStartNext: z
    .boolean()
    .describe("Whether `POST /kyc/{nextLevel}/start` (or /kyc/identity) is allowed now"),
  cases: z.array(kycCaseView),
});

export const identityResponse = z.object({
  level: kycLevelField,
  firstName: z.string(),
  lastName: z.string(),
});

export const kycStartParams = z.object({ level: z.enum(["2", "3"]) });
export const kycStartResponse = z.object({ case: kycCaseView });

export const kycWebhookBody = z.object({ providerRef: z.string().min(6).max(200) });
export const kycWebhookResponse = z.object({ ok: z.literal(true) });

export const limitsResponse = z.object({
  level: kycLevelField,
  perTxMinor: z
    .string()
    .nullable()
    .describe("Rial minor units as a decimal string; null = no per-transaction cap"),
  dailyTxMinor: z.string(),
  dailyWithdrawMinor: z.string(),
  effectiveFrom: z.string().nullable().describe("ISO 8601; null at level 0 (nothing is allowed)"),
});

// ---- Bank accounts ---------------------------------------------------------------------------------

export const ibanField = z
  .string()
  .max(64)
  .transform((value) => normalizeIban(value));

export const bankAccountBody = z.object({ iban: ibanField });

export const bankAccountView = z.object({
  id: z.uuid(),
  iban: z.string().describe("Masked, e.g. IR12****…3456"),
  bankCode: z.string(),
  bankName: z.string(),
  ownerName: z.string().describe("The name the bank returned, which matched the verified name"),
  verifiedAt: z.string().describe("ISO 8601, UTC"),
  createdAt: z.string().describe("ISO 8601, UTC"),
});
export const bankAccountsResponse = z.object({ bankAccounts: z.array(bankAccountView) });
export const bankAccountParams = z.object({ id: z.uuid() });
