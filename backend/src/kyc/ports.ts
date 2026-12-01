/**
 * Provider ports (DEVELOPMENT_PLAN.md D6). Each has an in-repo fake (`fakes.ts`) for development and
 * tests; the real Finnotech or Jibit adapter plugs in behind the same interface once a contract exists.
 * Domain code never talks to a provider directly and never sees its wire format.
 */

export const IDENTITY_INQUIRY = Symbol("IDENTITY_INQUIRY");
export const KYC_PROVIDER = Symbol("KYC_PROVIDER");
export const BANK_INQUIRY = Symbol("BANK_INQUIRY");

/** A birth date as people write it in Iran: the Jalali calendar. The server never converts it. */
export interface JalaliBirthDate {
  year: number;
  month: number;
  day: number;
}

/** The provider is down, timed out or refused our credentials: nothing was decided. */
export class ProviderUnavailableError extends Error {
  constructor(message = "provider unavailable") {
    super(message);
    this.name = "ProviderUnavailableError";
  }
}

export interface IdentityInquiry {
  /** Shahkar: is this mobile number registered to this national ID? */
  matchMobile(nationalId: string, mobileE164: string): Promise<boolean>;
  /** The name the civil registry holds for this national ID and birth date; null when they do not match. */
  lookupName(
    nationalId: string,
    birthDate: JalaliBirthDate,
  ): Promise<{ firstName: string; lastName: string } | null>;
}

export type KycCaseDecision = "pending" | "approved" | "rejected";

export interface KycProvider {
  /**
   * Opens a verification case (document and liveness checks) at the provider. `redirectUrl` is where the
   * customer completes it, or null when the provider needs nothing more from them.
   */
  startCase(input: {
    caseId: string;
    level: 2 | 3;
    subject: { nationalId: string; mobileE164: string; firstName: string; lastName: string };
  }): Promise<{ providerRef: string; redirectUrl: string | null }>;
  /** The provider's current view of a case: the source of truth for a decision. */
  getCase(providerRef: string): Promise<{
    status: KycCaseDecision;
    reasonCode?: string;
    payload?: Record<string, unknown>;
  }>;
}

export interface BankInquiry {
  /** Owner of the account behind an IBAN; null when the IBAN is unknown. */
  inquireIban(iban: string): Promise<{ ownerName: string; active: boolean } | null>;
}
