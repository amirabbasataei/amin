import { Module, type DynamicModule } from "@nestjs/common";
import { BankAccountsController } from "../banking/bank-accounts.controller";
import { BankAccountsService } from "../banking/bank-accounts.service";
import type { Env } from "../config/env";
import { DomainModule } from "../domain/domain.module";
import { CryptoService } from "../platform/crypto/crypto.service";
import {
  FakeBankInquiry,
  FakeIdentityInquiry,
  FakeKycProvider,
  UnavailableBankInquiry,
  UnavailableIdentityInquiry,
  UnavailableKycProvider,
} from "./fakes";
import { KycController, KycWebhookController, LimitsController } from "./kyc.controller";
import { KycPoller } from "./kyc.poller";
import { KycService } from "./kyc.service";
import { BANK_INQUIRY, IDENTITY_INQUIRY, KYC_PROVIDER } from "./ports";

/**
 * KYC levels, provider cases, limits and bank accounts. Public app only (customer routes behind
 * `SessionGuard`, plus the provider webhook). The providers are picked by `KYC_PROVIDER`.
 */
@Module({})
export class KycModule {
  static forRoot(env: Env): DynamicModule {
    const fake = env.KYC_PROVIDER === "fake";
    const identity = fake ? FakeIdentityInquiry : UnavailableIdentityInquiry;
    const kyc = fake ? FakeKycProvider : UnavailableKycProvider;
    const bank = fake ? FakeBankInquiry : UnavailableBankInquiry;
    return {
      module: KycModule,
      imports: [DomainModule],
      controllers: [KycController, LimitsController, KycWebhookController, BankAccountsController],
      providers: [
        CryptoService,
        identity,
        kyc,
        bank,
        { provide: IDENTITY_INQUIRY, useExisting: identity },
        { provide: KYC_PROVIDER, useExisting: kyc },
        { provide: BANK_INQUIRY, useExisting: bank },
        KycService,
        BankAccountsService,
        KycPoller,
      ],
      exports: [KycService],
    };
  }
}
