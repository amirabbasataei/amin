import { Module } from "@nestjs/common";
import { DomainModule } from "../domain/domain.module";
import { PolicyModule } from "../policy/policy.module";
import { PocketsService } from "./pockets.service";
import { TransactionsService } from "./transactions.service";
import { PocketsController, TransactionsController, WalletController } from "./wallet.controller";
import { WalletService } from "./wallet.service";

/**
 * The customer's view of their money: assets, holdings, pockets and transactions. Public app only (routes
 * sit behind `SessionGuard`). Reads only; balances change through `LedgerService`.
 */
@Module({
  imports: [DomainModule, PolicyModule],
  controllers: [WalletController, PocketsController, TransactionsController],
  providers: [WalletService, PocketsService, TransactionsService],
  exports: [WalletService],
})
export class WalletModule {}
