import { Module } from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import { DatabaseModule } from "../database/database.module";
import { LedgerModule } from "../ledger/ledger.module";
import { OutboxService } from "../outbox/outbox.service";
import { Db } from "../platform/db/db";

/**
 * The services every feature module builds on: the transaction helper, the ledger, the audit log and the
 * outbox. Needs `PlatformModule` (clock, queue) and `DatabaseModule` in the same app.
 */
@Module({
  imports: [DatabaseModule, LedgerModule],
  providers: [Db, AuditService, OutboxService],
  exports: [Db, LedgerModule, AuditService, OutboxService],
})
export class DomainModule {}
