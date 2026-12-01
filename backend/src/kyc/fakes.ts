import { Inject, Injectable } from "@nestjs/common";
import { Clock } from "../platform/clock/clock";
import {
  ProviderUnavailableError,
  type BankInquiry,
  type IdentityInquiry,
  type JalaliBirthDate,
  type KycCaseDecision,
  type KycProvider,
} from "./ports";

/** The name every fake returns unless a test or the rules below say otherwise. */
export const FAKE_PERSON = { firstName: "علی", lastName: "رضایی" } as const;
export const FAKE_STRANGER = "مریم احمدی";

/**
 * Fake Shahkar and civil registry. Rules for anyone driving it over HTTP (the Ubuntu verify script):
 * - a national ID starting with `9` is registered to another mobile number (Shahkar says no);
 * - a birth year of 1300 is unknown to the registry;
 * - everything else matches and is named «علی رضایی».
 * Tests call `register` / `unavailable` for anything more specific.
 */
@Injectable()
export class FakeIdentityInquiry implements IdentityInquiry {
  private readonly people = new Map<
    string,
    { mobileE164: string; firstName: string; lastName: string }
  >();
  private down = false;
  readonly calls: string[] = [];

  register(
    nationalId: string,
    person: { mobileE164: string; firstName: string; lastName: string },
  ) {
    this.people.set(nationalId, person);
  }
  unavailable(value = true) {
    this.down = value;
  }

  matchMobile(nationalId: string, mobileE164: string): Promise<boolean> {
    this.calls.push("matchMobile");
    if (this.down) return Promise.reject(new ProviderUnavailableError());
    const known = this.people.get(nationalId);
    if (known) return Promise.resolve(known.mobileE164 === mobileE164);
    return Promise.resolve(!nationalId.startsWith("9"));
  }

  lookupName(nationalId: string, birthDate: JalaliBirthDate) {
    this.calls.push("lookupName");
    if (this.down) return Promise.reject(new ProviderUnavailableError());
    const known = this.people.get(nationalId);
    if (known) return Promise.resolve({ firstName: known.firstName, lastName: known.lastName });
    if (birthDate.year === 1300) return Promise.resolve(null);
    return Promise.resolve({ ...FAKE_PERSON });
  }
}

/**
 * Fake bank owner inquiry. By default the owner is «علی رضایی» (the fake person). Rules by the last digit
 * of the IBAN, for HTTP-only checks: `9` -> owned by someone else, `8` -> no such account, `7` -> closed.
 */
@Injectable()
export class FakeBankInquiry implements BankInquiry {
  private readonly accounts = new Map<string, { ownerName: string; active: boolean } | null>();
  private down = false;
  readonly calls: string[] = [];

  register(iban: string, account: { ownerName: string; active?: boolean } | null) {
    this.accounts.set(
      iban,
      account && { ownerName: account.ownerName, active: account.active ?? true },
    );
  }
  unavailable(value = true) {
    this.down = value;
  }

  inquireIban(iban: string) {
    this.calls.push(iban);
    if (this.down) return Promise.reject(new ProviderUnavailableError());
    if (this.accounts.has(iban)) return Promise.resolve(this.accounts.get(iban) ?? null);
    const last = iban.slice(-1);
    if (last === "9") return Promise.resolve({ ownerName: FAKE_STRANGER, active: true });
    if (last === "8") return Promise.resolve(null);
    if (last === "7") {
      return Promise.resolve({
        ownerName: `${FAKE_PERSON.firstName} ${FAKE_PERSON.lastName}`,
        active: false,
      });
    }
    return Promise.resolve({
      ownerName: `${FAKE_PERSON.firstName} ${FAKE_PERSON.lastName}`,
      active: true,
    });
  }
}

interface FakeCase {
  startedAt: number;
  decision: KycCaseDecision;
  reasonCode?: string;
  /** Set by `decide`; an explicit decision beats the automatic one. */
  explicit: boolean;
}

/**
 * Fake eKYC provider. A case is decided by `decide(ref, ...)` in tests. Without that it approves itself
 * `autoApproveAfterMs` after it was opened (by the injected Clock: a FakeClock never moves, so tests stay
 * pending until they decide; the development server approves after 2 seconds).
 */
@Injectable()
export class FakeKycProvider implements KycProvider {
  private readonly cases = new Map<string, FakeCase>();
  private down = false;
  autoApproveAfterMs = 2000;
  readonly started: { caseId: string; level: 2 | 3 }[] = [];

  constructor(@Inject(Clock) private readonly clock: Clock) {}

  unavailable(value = true) {
    this.down = value;
  }

  decide(providerRef: string, decision: KycCaseDecision, reasonCode?: string) {
    const c = this.cases.get(providerRef);
    if (!c) throw new Error(`unknown fake case ${providerRef}`);
    c.decision = decision;
    c.explicit = true;
    if (reasonCode !== undefined) c.reasonCode = reasonCode;
  }

  /** The reference of the most recent case, for tests that did not keep it. */
  lastRef(): string {
    const refs = [...this.cases.keys()];
    const last = refs[refs.length - 1];
    if (!last) throw new Error("no fake case was started");
    return last;
  }

  startCase(input: { caseId: string; level: 2 | 3 }) {
    if (this.down) return Promise.reject(new ProviderUnavailableError());
    const providerRef = `fake_${crypto.randomUUID()}`;
    this.cases.set(providerRef, {
      startedAt: this.clock.now().getTime(),
      decision: "pending",
      explicit: false,
    });
    this.started.push({ caseId: input.caseId, level: input.level });
    return Promise.resolve({ providerRef, redirectUrl: null });
  }

  getCase(providerRef: string) {
    if (this.down) return Promise.reject(new ProviderUnavailableError());
    const c = this.cases.get(providerRef);
    if (!c) return Promise.reject(new ProviderUnavailableError("unknown case"));
    let decision = c.decision;
    if (!c.explicit && this.clock.now().getTime() - c.startedAt >= this.autoApproveAfterMs) {
      decision = "approved";
    }
    return Promise.resolve({
      status: decision,
      ...(c.reasonCode ? { reasonCode: c.reasonCode } : {}),
      payload: { source: "fake" },
    });
  }
}

/** `KYC_PROVIDER=none`: no provider is configured, so nothing can be decided. */
@Injectable()
export class UnavailableIdentityInquiry implements IdentityInquiry {
  matchMobile(): Promise<boolean> {
    return Promise.reject(new ProviderUnavailableError("no identity provider is configured"));
  }
  lookupName(): Promise<never> {
    return Promise.reject(new ProviderUnavailableError("no identity provider is configured"));
  }
}

@Injectable()
export class UnavailableKycProvider implements KycProvider {
  startCase(): Promise<never> {
    return Promise.reject(new ProviderUnavailableError("no KYC provider is configured"));
  }
  getCase(): Promise<never> {
    return Promise.reject(new ProviderUnavailableError("no KYC provider is configured"));
  }
}

@Injectable()
export class UnavailableBankInquiry implements BankInquiry {
  inquireIban(): Promise<never> {
    return Promise.reject(new ProviderUnavailableError("no bank inquiry provider is configured"));
  }
}
