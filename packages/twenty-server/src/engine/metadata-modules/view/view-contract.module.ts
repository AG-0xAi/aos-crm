import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ViewContractEntity } from 'src/engine/metadata-modules/view/entities/view-contract.entity';
import { ViewContractService } from 'src/engine/metadata-modules/view/services/view-contract.service';
import { provideWorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/provide-workspace-scoped-repository';
import { WorkspaceCacheModule } from 'src/engine/workspace-cache/workspace-cache.module';

// Global because ViewService, which checks the contract, is provided by
// ViewPermissionsModule while ViewModule imports that module.
@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([ViewContractEntity]),
    WorkspaceCacheModule,
  ],
  providers: [
    ViewContractService,
    provideWorkspaceScopedRepository(ViewContractEntity),
  ],
  exports: [ViewContractService],
})
export class ViewContractModule {}
