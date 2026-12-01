import { Module } from "@nestjs/common";
import { CatalogService } from "../catalog/catalog.service";
import { DomainModule } from "../domain/domain.module";
import { PolicyService } from "./policy.service";

/** The rules engine and the catalog it reads. Needs `PlatformModule` (clock) in the same app. */
@Module({
  imports: [DomainModule],
  providers: [CatalogService, PolicyService],
  exports: [CatalogService, PolicyService],
})
export class PolicyModule {}
