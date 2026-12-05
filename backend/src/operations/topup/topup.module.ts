import { Module, type DynamicModule, type Provider } from "@nestjs/common";
import type { Env } from "../../config/env";
import { DomainModule } from "../../domain/domain.module";
import { FakePaymentGateway } from "../../integrations/psp/fake";
import { PAYMENT_GATEWAY } from "../../integrations/psp/port";
import { ZarinpalGateway } from "../../integrations/psp/zarinpal";
import { PolicyModule } from "../../policy/policy.module";
import { NoTopupHooks, TopupHooks } from "./topup.hooks";
import { PspCallbackController, TopupController } from "./topup.controller";
import { TopupPoller } from "./topup.poller";
import { TopupService } from "./topup.service";

/**
 * Money in, through the payment gateway picked by `PSP_PROVIDER`. Public app only: the customer routes sit
 * behind `SessionGuard`, the gateway's callback is public.
 */
@Module({})
export class TopupModule {
  static forRoot(env: Env): DynamicModule {
    const gateway: Provider[] =
      env.PSP_PROVIDER === "fake"
        ? [FakePaymentGateway, { provide: PAYMENT_GATEWAY, useExisting: FakePaymentGateway }]
        : [
            {
              provide: PAYMENT_GATEWAY,
              useFactory: () =>
                new ZarinpalGateway({
                  // `loadEnv` refuses to boot without it.
                  merchantId: env.ZARINPAL_MERCHANT_ID ?? "",
                  sandbox: env.ZARINPAL_SANDBOX,
                }),
            },
          ];
    return {
      module: TopupModule,
      imports: [DomainModule, PolicyModule],
      controllers: [TopupController, PspCallbackController],
      providers: [
        ...gateway,
        TopupService,
        TopupPoller,
        { provide: TopupHooks, useClass: NoTopupHooks },
      ],
      exports: [TopupService],
    };
  }
}
