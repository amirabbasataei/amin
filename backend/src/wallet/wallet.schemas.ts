import { z } from "zod";

const minorString = z
  .string()
  .regex(/^(0|[1-9]\d{0,77})$/)
  .describe("Minor units as a decimal string");
const signedMinorString = z
  .string()
  .regex(/^-?(0|[1-9]\d{0,77})$/)
  .describe("Signed minor units as a decimal string: positive credited the pocket");
const isoDate = z.string().describe("ISO 8601, UTC");

export const actionView = z.object({
  action: z.string(),
  allowed: z.boolean(),
  reason: z
    .object({ code: z.string(), params: z.record(z.string(), z.unknown()) })
    .nullable()
    .describe("Why the action is refused: a problem code with its params; null when allowed"),
});

// ---- Assets -----------------------------------------------------------------------------------------

export const assetView = z.object({
  id: z.string(),
  kind: z.string(),
  product: z.enum(["kif", "amian", "qatreh", "gold"]),
  name: z.string(),
  shortName: z.string(),
  unit: z.string(),
  decimals: z.number().int().describe("minor units = amount * 10^decimals"),
  countsInTotal: z.boolean(),
  status: z.enum(["live", "soon", "disabled"]),
  statusNote: z.string().nullable(),
  rules: z.object({
    transferable: z.boolean(),
    withdrawable: z.boolean(),
    convertTo: z.array(z.string()),
    lockDays: z.number().int(),
    minKyc: z.number().int(),
    noWithdrawReason: z.string().nullable(),
  }),
});
export const assetsResponse = z.object({ assets: z.array(assetView) });

// ---- Wallet -----------------------------------------------------------------------------------------

export const holdingView = z.object({
  id: z.uuid().describe("The ledger account id"),
  pocketId: z.uuid(),
  assetId: z.string(),
  state: z.enum(["free", "blocked", "locked", "pending", "pledged", "claimable"]),
  amountMinor: minorString,
  unlockAt: isoDate.nullable().describe("When a locked position unlocks"),
  valueMinor: minorString
    .nullable()
    .describe("Rial value; null while there is no price for the asset (before the price feed)"),
  allowedActions: z.array(actionView),
});

export const walletTotals = z.object({
  assetId: z.literal("rial"),
  totalMinor: minorString.describe("Value of the holdings that count towards the total"),
  withdrawableMinor: minorString.describe("Free or claimable rial in pockets that are not locked"),
  givingMinor: minorString.describe("Value of the holdings that do not count (charity, waqf)"),
  complete: z
    .boolean()
    .describe("False while some holding has no price yet, so the totals are a lower bound"),
});

export const walletResponse = z.object({
  totals: walletTotals,
  holdings: z.array(holdingView),
});

// ---- Pockets ----------------------------------------------------------------------------------------

const tokenField = z
  .string()
  .regex(/^[a-z][a-z0-9-]{1,23}$/)
  .describe("A display token the client maps to a colour or icon");
const pocketName = z
  .string()
  .transform((s) => s.trim().replace(/\s+/g, " "))
  .pipe(z.string().min(1).max(40));
const goalField = z
  .string()
  .regex(/^[1-9]\d{0,17}$/)
  .describe("Goal in rial minor units");

export const pocketView = z.object({
  id: z.uuid(),
  kind: z.enum(["system", "goal", "org"]),
  code: z
    .string()
    .nullable()
    .describe("Stable name of a default pocket, e.g. main; null for goals"),
  product: z.enum(["kif", "amian", "qatreh", "gold"]),
  name: z.string(),
  color: z.string().nullable(),
  icon: z.string().nullable(),
  goalMinor: minorString.nullable(),
  lockedUntil: isoDate.nullable().describe("Set only while the lock is in force (server clock)"),
  createdAt: isoDate,
  valueMinor: minorString.nullable().describe("Rial value of what the pocket holds"),
  complete: z.boolean().describe("False while some holding has no price yet"),
  allowedActions: z.array(actionView),
});
export const pocketsResponse = z.object({ pockets: z.array(pocketView) });

export const pocketParams = z.object({ id: z.uuid() });

export const createPocketBody = z.object({
  name: pocketName,
  color: tokenField.optional(),
  icon: tokenField.optional(),
  goalMinor: goalField.optional(),
});

export const patchPocketBody = z
  .object({
    name: pocketName.optional(),
    color: tokenField.optional(),
    icon: tokenField.optional(),
    goalMinor: goalField.nullable().optional().describe("null removes the goal"),
  })
  .refine((b) => Object.keys(b).length > 0, { message: "Nothing to change" });

export const lockPocketBody = z.object({
  until: z.iso
    .datetime()
    .describe("ISO 8601 instant; must be in the future and later than any current lock"),
});

// ---- Transactions -----------------------------------------------------------------------------------

export const transactionsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  cursor: z.string().max(200).optional(),
  assetId: z.string().max(40).optional(),
  pocketId: z.uuid().optional(),
  type: z.string().max(60).optional(),
  from: z.iso.datetime().optional().describe("Only transactions at or after this instant"),
  to: z.iso.datetime().optional().describe("Only transactions before this instant"),
});

export const transactionView = z.object({
  ref: z.string().describe("Customer-visible reference, e.g. KF-7H2K9QXM4B"),
  type: z.string(),
  createdAt: isoDate,
  entries: z.array(
    z.object({
      pocketId: z.uuid(),
      assetId: z.string(),
      state: z.enum(["free", "blocked", "locked", "pending", "pledged", "claimable"]),
      amountMinor: signedMinorString,
    }),
  ),
});
export const transactionsResponse = z.object({
  items: z.array(transactionView),
  nextCursor: z.string().nullable(),
});
export const transactionParams = z.object({ ref: z.string().max(40) });
