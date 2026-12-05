import { z } from "zod";
import { DISPUTE_CATEGORIES, DISPUTE_STATUSES } from "./disputes.rules";
import { SEARCH_KINDS } from "./user-query";

const isoDate = z.string().describe("ISO 8601, UTC");
const minorString = z.string().describe("Minor units as a decimal string");
const signedMinorString = z.string().describe("Signed minor units as a decimal string");
const balanceState = z.enum(["free", "blocked", "locked", "pending", "pledged", "claimable"]);
const masked = z.string().describe("Masked on the server; the full value needs a reveal");

/** Why a member does something with personal data or a customer's access. */
const reason = z
  .string()
  .trim()
  .min(5)
  .max(500)
  .describe("Why; written to the audit log. Do not put personal data in it.");

const text = (max: number) => z.string().trim().min(1).max(max);

const pageQuery = {
  limit: z.coerce.number().int().min(1).max(100).default(30),
  cursor: z.string().max(200).optional(),
};
const nextCursor = z.string().nullable();

// ---- Users ------------------------------------------------------------------------------------------

export const userParams = z.object({ id: z.uuid() });
export const sessionParams = z.object({ id: z.uuid(), sessionId: z.uuid() });

export const usersQuery = z.object({
  q: z
    .string()
    .trim()
    .max(80)
    .optional()
    .describe(
      "A mobile number, national ID, user id or transaction reference (Persian digits accepted). Empty: newest customers.",
    ),
  ...pageQuery,
});

const userStatus = z.enum(["active", "suspended", "closed"]);

export const userListItem = z.object({
  id: z.uuid(),
  phoneMasked: masked,
  nameMasked: masked.nullable(),
  kycLevel: z.number().int(),
  status: userStatus,
  createdAt: isoDate,
});

export const usersResponse = z.object({
  items: z.array(userListItem),
  nextCursor,
  searchedAs: z
    .array(z.enum(SEARCH_KINDS))
    .nullable()
    .describe("How `q` was read; null without `q`; empty when it is none of the accepted forms"),
});

export const sessionView = z.object({
  id: z.uuid(),
  createdAt: isoDate,
  userAgent: z.string().nullable(),
  ipHint: z.string().nullable().describe("Coarse client address, e.g. 5.113.x.x"),
});
export const sessionsResponse = z.object({ sessions: z.array(sessionView) });

export const revokeSessionsBody = z.object({ reason });
export const revokeSessionsResponse = z.object({
  revoked: z.number().int().describe("How many sessions were ended"),
});

const transactionEntry = z.object({
  pocketId: z.uuid(),
  assetId: z.string(),
  state: balanceState,
  amountMinor: signedMinorString,
});
export const userTransaction = z.object({
  ref: z.string(),
  type: z.string(),
  createdAt: isoDate,
  entries: z.array(transactionEntry),
});
export const userTransactionsQuery = z.object(pageQuery);
export const userTransactionsResponse = z.object({
  items: z.array(userTransaction),
  nextCursor,
});

const disputeStatus = z.enum(DISPUTE_STATUSES);
const disputeCategory = z.enum(DISPUTE_CATEGORIES);

export const disputeSummary = z.object({
  id: z.uuid(),
  caseNo: z.string(),
  userId: z.uuid(),
  userPhoneMasked: masked,
  userNameMasked: masked.nullable(),
  transactionRef: z.string().nullable(),
  category: disputeCategory,
  subject: z.string(),
  status: disputeStatus,
  assignee: z.object({ id: z.uuid(), fullName: z.string() }).nullable(),
  createdAt: isoDate,
  updatedAt: isoDate,
  closedAt: isoDate.nullable(),
});

export const userDetailResponse = z.object({
  profile: z.object({
    id: z.uuid(),
    status: userStatus,
    kycLevel: z.number().int(),
    createdAt: isoDate,
    phoneMasked: masked,
    nameMasked: masked.nullable(),
    legacyAmianLinked: z.boolean(),
  }),
  identity: z.object({
    verifiedAt: isoDate.nullable(),
    nationalIdMasked: masked.nullable(),
    limits: z.object({
      perTxMinor: minorString.nullable(),
      dailyTxMinor: minorString,
      dailyWithdrawMinor: minorString,
      usedTodayTxMinor: minorString,
      usedTodayWithdrawMinor: minorString,
    }),
    cases: z.array(
      z.object({
        id: z.uuid(),
        level: z.number().int(),
        provider: z.string(),
        status: z.enum(["pending", "approved", "rejected", "expired"]),
        reasonCode: z.string().nullable(),
        createdAt: isoDate,
        decidedAt: isoDate.nullable(),
      }),
    ),
  }),
  wallet: z.object({
    totals: z.object({
      assetId: z.literal("rial"),
      totalMinor: minorString,
      withdrawableMinor: minorString,
      givingMinor: minorString,
      complete: z.boolean().describe("False while some holding has no price yet"),
    }),
    pockets: z.array(
      z.object({
        id: z.uuid(),
        kind: z.enum(["system", "goal", "org"]),
        code: z.string().nullable(),
        name: z.string(),
        goalMinor: minorString.nullable(),
        lockedUntil: isoDate.nullable(),
        valueMinor: minorString.nullable(),
        complete: z.boolean(),
      }),
    ),
    holdings: z.array(
      z.object({
        id: z.uuid(),
        pocketId: z.uuid(),
        assetId: z.string(),
        state: balanceState,
        amountMinor: minorString,
        unlockAt: isoDate.nullable(),
        valueMinor: minorString.nullable(),
      }),
    ),
    assets: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        unit: z.string(),
        decimals: z.number().int(),
      }),
    ),
  }),
  bankAccounts: z.array(
    z.object({
      id: z.uuid(),
      ibanMasked: masked,
      bankName: z.string(),
      ownerNameMasked: masked.nullable(),
      verifiedAt: isoDate,
      createdAt: isoDate,
      deletedAt: isoDate.nullable(),
    }),
  ),
  sessions: z.array(sessionView),
  passkeys: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      createdAt: isoDate,
      lastUsedAt: isoDate.nullable(),
      revokedAt: isoDate.nullable(),
    }),
  ),
  transactions: userTransactionsResponse
    .nullable()
    .describe("The newest page; null without `tx.read`"),
  disputes: z.array(disputeSummary).nullable().describe("Null without `disputes.read`"),
  activity: z
    .array(
      z.object({
        seq: z.string(),
        at: isoDate,
        actorKind: z.enum(["user", "staff", "system"]),
        actorName: z.string().nullable().describe("The staff member's name, when staff acted"),
        action: z.string(),
        details: z.unknown().describe("The audit entry's redacted `after`"),
        ip: z.string().nullable(),
      }),
    )
    .nullable()
    .describe("The newest audit entries about this customer; null without `audit.read`"),
});

export const REVEAL_FIELDS = ["phone", "fullName", "nationalId", "iban"] as const;

export const revealBody = z
  .object({
    field: z.enum(REVEAL_FIELDS),
    bankAccountId: z.uuid().optional().describe("Required for `iban`, refused otherwise"),
    reason,
  })
  .refine((b) => (b.field === "iban") === (b.bankAccountId !== undefined), {
    message: "bankAccountId goes with field `iban` and nothing else",
    path: ["bankAccountId"],
  });
export const revealResponse = z.object({
  field: z.enum(REVEAL_FIELDS),
  value: z.string().describe("The full value. Show it, never store it."),
});

// ---- Transactions -----------------------------------------------------------------------------------

export const adminTransactionParams = z.object({ ref: z.string().max(40) });

const txLink = z.object({ ref: z.string(), type: z.string(), createdAt: isoDate });

export const adminTransactionResponse = z.object({
  ref: z.string(),
  type: z.string(),
  createdAt: isoDate,
  meta: z.unknown().describe("The posting's metadata, with sensitive keys masked"),
  reverses: txLink.nullable().describe("The transaction this one reverses"),
  reversedBy: txLink.nullable().describe("The reversal of this transaction"),
  entries: z.array(
    z.object({
      ownerKind: z.enum(["user", "org", "system"]),
      userId: z.uuid().nullable(),
      pocketId: z.uuid(),
      pocketName: z.string(),
      pocketCode: z.string().nullable(),
      assetId: z.string(),
      assetName: z.string().nullable(),
      unit: z.string().nullable(),
      decimals: z.number().int(),
      state: balanceState,
      amountMinor: signedMinorString,
    }),
  ),
  operation: z
    .object({
      id: z.uuid(),
      type: z.string(),
      status: z.string(),
      amountRialMinor: minorString.nullable(),
      createdAt: isoDate,
      updatedAt: isoDate,
      request: z.unknown().describe("Redacted"),
      result: z.unknown().describe("Redacted; provider references live here"),
    })
    .nullable()
    .describe("The business operation that posted it, when there is one"),
  related: z.array(txLink).describe("The other postings of the same operation"),
  disputes: z
    .array(
      z.object({ id: z.uuid(), caseNo: z.string(), subject: z.string(), status: disputeStatus }),
    )
    .nullable()
    .describe("Cases about this transaction; null without `disputes.read`"),
});

// ---- Disputes ---------------------------------------------------------------------------------------

export const disputeParams = z.object({ id: z.uuid() });

export const disputesQuery = z.object({
  status: z
    .enum([...DISPUTE_STATUSES, "active"])
    .optional()
    .describe("`active` is every status that is not closed"),
  assignee: z.enum(["me", "none"]).optional(),
  userId: z.uuid().optional(),
  ...pageQuery,
});
export const disputesResponse = z.object({ items: z.array(disputeSummary), nextCursor });

export const disputeDetailResponse = z.object({
  dispute: disputeSummary,
  events: z.array(
    z.object({
      id: z.string(),
      at: isoDate,
      kind: z.enum(["opened", "status", "assigned", "note"]),
      actorKind: z.enum(["staff", "user", "system"]),
      actorName: z.string().nullable(),
      visibility: z.enum(["internal", "customer"]),
      fromStatus: disputeStatus.nullable(),
      toStatus: disputeStatus.nullable(),
      assigneeName: z.string().nullable(),
      body: z.string().nullable(),
    }),
  ),
  transitions: z
    .array(z.object({ to: disputeStatus, noteRequired: z.boolean() }))
    .describe("The status changes the server will accept now"),
});

export const assigneesResponse = z.object({
  assignees: z.array(z.object({ id: z.uuid(), fullName: z.string() })),
});

const visibility = z
  .enum(["internal", "customer"])
  .describe("`customer` is a message the customer will see once the customer side exists");

export const createDisputeBody = z.object({
  userId: z.uuid(),
  transactionRef: z.string().trim().max(40).optional(),
  category: disputeCategory,
  subject: z.string().trim().min(3).max(120),
  note: text(2000).optional().describe("The first internal note"),
});

export const changeStatusBody = z.object({
  from: disputeStatus.describe("The status the member saw; a stale page is refused"),
  to: disputeStatus,
  note: text(2000).optional(),
  visibility: visibility.default("internal"),
});

export const assignBody = z.object({
  assigneeId: z.uuid().nullable().describe("null unassigns the case"),
});

export const noteBody = z.object({ body: text(2000), visibility });
