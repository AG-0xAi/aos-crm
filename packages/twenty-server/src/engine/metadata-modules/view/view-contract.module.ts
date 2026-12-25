import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ViewContractFreshnessCronCommand } from 'src/engine/metadata-modules/view/crons/view-contract-freshness.cron.command';
import { ViewContractEntity } from 'src/engine/metadata-modules/view/entities/view-contract.entity';
import { ViewContractService } from 'src/engine/metadata-modules/view/services/view-contract.service';
import { provideWorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/provide-workspace-scoped-repository';
import { WorkspaceCacheModule } from 'src/engine/workspace-cache/workspace-cache.module';

// Global because ViewService, which checks the contract, is provided by
// ViewPermissionsModule while ViewModule imports that module. That also makes
// the cron command available to cron:register:all.
@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([ViewContractEntity]),
    WorkspaceCacheModule,
  ],
  providers: [
    ViewContractFreshnessCronCommand,
    ViewContractService,
    provideWorkspaceScopedRepository(ViewContractEntity),
  ],
  exports: [ViewContractFreshnessCronCommand, ViewContractService],
})
export class ViewContractModule {}
