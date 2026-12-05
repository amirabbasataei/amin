import { Module } from "@nestjs/common";
import { DomainModule } from "../domain/domain.module";
import { SessionService } from "../identity/session.service";
import { CryptoService } from "../platform/crypto/crypto.service";
import { PolicyModule } from "../policy/policy.module";
import { TransactionsService } from "../wallet/transactions.service";
import { WalletService } from "../wallet/wallet.service";
import { DisputesController } from "./disputes.controller";
import { DisputesService } from "./disputes.service";
import { SupportTransactionsController } from "./transactions.controller";
import { SupportTransactionsService } from "./transactions.service";
import { SupportUsersController } from "./users.controller";
import { SupportUsersService } from "./users.service";

/**
 * Support and users for the staff panel (DEVELOPMENT_PLAN.md Phase 13). Admin app only: every route sits
 * behind `StaffSessionGuard`. It reads the customer's data through the same services the customer's own
 * API uses, as providers here: never import `IdentityModule` or `WalletModule`, which would put customer
 * controllers (and the customer guard) on the admin listener.
 */
@Module({
  imports: [DomainModule, PolicyModule],
  controllers: [SupportUsersController, SupportTransactionsController, DisputesController],
  providers: [
    CryptoService,
    SessionService,
    WalletService,
    TransactionsService,
    DisputesService,
    SupportUsersService,
    SupportTransactionsService,
  ],
})
export class SupportModule {}
