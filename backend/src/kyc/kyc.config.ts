/** Numbers for KYC and bank accounts. Change them here, not inline. */
export const KYC = {
  /** Identity checks per customer per hour (each one calls Shahkar and the registry: probing is capped). */
  identityAttempts: { max: 5, windowMs: 60 * 60 * 1000 },
  /** Provider case starts per customer per day. */
  caseStarts: { max: 5, windowMs: 24 * 60 * 60 * 1000 },
  /** A case whose provider never accepted it is given up after this long. */
  unacceptedCaseMs: 10 * 60 * 1000,
  /** A case the provider never decides is expired after this long. */
  pendingCaseMs: 30 * 24 * 60 * 60 * 1000,
  pollBatch: 50,
} as const;

export const BANKING = {
  maxAccounts: 5,
  /** IBAN owner inquiries per customer per hour. */
  inquiries: { max: 10, windowMs: 60 * 60 * 1000 },
} as const;
