/**
 * Customer, transaction and case fixtures in the shape of the admin API, for vitest and Playwright only.
 * Personal values arrive masked, as the server sends them. No imports with path aliases: the browser tests
 * load this file too.
 */
export const USER_ID = "55555555-5555-4555-8555-555555555555";
export const POCKET_ID = "66666666-6666-4666-8666-666666666666";
export const BANK_ID = "77777777-7777-4777-8777-777777777777";
export const SESSION_ID = "88888888-8888-4888-8888-888888888888";
export const DISPUTE_ID = "99999999-9999-4999-8999-999999999999";
export const STAFF_ID = "33333333-3333-4333-8333-333333333333";
export const TX_REF = "KF-7H2K9QXM4B";

export const userListItem = {
  id: USER_ID,
  phoneMasked: "0912•••4567",
  nameMasked: "علی ر•••",
  kycLevel: 1,
  status: "active" as const,
  createdAt: "2026-11-01T08:00:00.000Z",
};

export const disputeSummary = {
  id: DISPUTE_ID,
  caseNo: "12",
  userId: USER_ID,
  userPhoneMasked: "0912•••4567",
  userNameMasked: "علی ر•••",
  transactionRef: TX_REF,
  category: "transaction" as const,
  subject: "برداشت ناموفق",
  status: "open" as "open" | "in_progress" | "resolved",
  assignee: null as { id: string; fullName: string } | null,
  createdAt: "2026-11-30T08:00:00.000Z",
  updatedAt: "2026-11-30T08:00:00.000Z",
  closedAt: null as string | null,
};

export const userTransactions = {
  items: [
    {
      ref: TX_REF,
      type: "test_funding",
      createdAt: "2026-11-20T08:00:00.000Z",
      entries: [
        { pocketId: POCKET_ID, assetId: "rial", state: "free" as const, amountMinor: "5000000" },
      ],
    },
  ],
  nextCursor: null as string | null,
};

export const userDetail = {
  profile: { ...userListItem, legacyAmianLinked: false },
  identity: {
    verifiedAt: "2026-11-02T08:00:00.000Z",
    nationalIdMasked: "••••••6789",
    limits: {
      perTxMinor: null,
      dailyTxMinor: "50000000",
      dailyWithdrawMinor: "20000000",
      usedTodayTxMinor: "0",
      usedTodayWithdrawMinor: "0",
    },
    cases: [
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        level: 1,
        provider: "fake",
        status: "approved" as const,
        reasonCode: null,
        createdAt: "2026-11-02T08:00:00.000Z",
        decidedAt: "2026-11-02T08:00:00.000Z",
      },
    ],
  },
  wallet: {
    totals: {
      assetId: "rial" as const,
      totalMinor: "5000000",
      withdrawableMinor: "4000000",
      givingMinor: "0",
      complete: true,
    },
    pockets: [
      {
        id: POCKET_ID,
        kind: "system" as const,
        code: "main",
        name: "جیب اصلی",
        goalMinor: null,
        lockedUntil: null,
        valueMinor: "5000000",
        complete: true,
      },
    ],
    holdings: [
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        pocketId: POCKET_ID,
        assetId: "rial",
        state: "free" as const,
        amountMinor: "4000000",
        unlockAt: null,
        valueMinor: "4000000",
      },
      {
        id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        pocketId: POCKET_ID,
        assetId: "rial",
        state: "blocked" as const,
        amountMinor: "1000000",
        unlockAt: null,
        valueMinor: "1000000",
      },
    ],
    assets: [{ id: "rial", name: "ریال", unit: "ریال", decimals: 0 }],
  },
  bankAccounts: [
    {
      id: BANK_ID,
      ibanMasked: "IR•• •••• … 13001",
      bankName: "بانک پارسیان",
      ownerNameMasked: "علی ر•••",
      verifiedAt: "2026-11-03T08:00:00.000Z",
      createdAt: "2026-11-03T08:00:00.000Z",
      deletedAt: null,
    },
  ],
  sessions: [
    {
      id: SESSION_ID,
      createdAt: "2026-11-30T07:00:00.000Z",
      userAgent: "Firefox",
      ipHint: "5.113.x.x",
    },
  ],
  passkeys: [],
  transactions: userTransactions as typeof userTransactions | null,
  disputes: [disputeSummary] as (typeof disputeSummary)[] | null,
  activity: null as
    | null
    | {
        seq: string;
        at: string;
        actorKind: "user" | "staff" | "system";
        actorName: string | null;
        action: string;
        details: unknown;
        ip: string | null;
      }[],
};

export const adminTransaction = {
  ref: TX_REF,
  type: "test_funding",
  createdAt: "2026-11-20T08:00:00.000Z",
  meta: { note: "fixture" },
  reverses: null,
  reversedBy: null,
  entries: [
    {
      ownerKind: "system" as const,
      userId: null,
      pocketId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      pocketName: "suspense",
      pocketCode: "suspense",
      assetId: "rial",
      assetName: "ریال",
      unit: "ریال",
      decimals: 0,
      state: "free" as const,
      amountMinor: "-5000000",
    },
    {
      ownerKind: "user" as const,
      userId: USER_ID,
      pocketId: POCKET_ID,
      pocketName: "جیب اصلی",
      pocketCode: "main",
      assetId: "rial",
      assetName: "ریال",
      unit: "ریال",
      decimals: 0,
      state: "free" as const,
      amountMinor: "5000000",
    },
  ],
  operation: null,
  related: [],
  disputes: [{ id: DISPUTE_ID, caseNo: "12", subject: "برداشت ناموفق", status: "open" as const }],
};

export const disputeDetail = {
  dispute: disputeSummary,
  events: [
    {
      id: "1",
      at: "2026-11-30T08:00:00.000Z",
      kind: "opened" as const,
      actorKind: "staff" as const,
      actorName: "علی پشتیبان",
      visibility: "internal" as const,
      fromStatus: null,
      toStatus: "open" as const,
      assigneeName: null,
      body: null,
    },
  ],
  transitions: [
    { to: "in_progress" as const, noteRequired: false },
    { to: "resolved" as const, noteRequired: true },
  ],
};
