import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ApplicationModule } from 'src/engine/core-modules/application/application.module';
import { ApplicationTranslationCatalogModule } from 'src/engine/metadata-modules/application-translation-catalog/application-translation-catalog.module';
import { WorkspaceManyOrAllFlatEntityMapsCacheModule } from 'src/engine/metadata-modules/flat-entity/services/workspace-many-or-all-flat-entity-maps-cache.module';
import { PermissionsModule } from 'src/engine/metadata-modules/permissions/permissions.module';
import { ViewFieldGroupModule } from 'src/engine/metadata-modules/view-field-group/view-field-group.module';
import { ViewFieldModule } from 'src/engine/metadata-modules/view-field/view-field.module';
import { ViewPermissionsModule } from 'src/engine/metadata-modules/view-permissions/view-permissions.module';
import { WorkflowEntity } from 'src/engine/core-modules/workflow/entities/workflow.entity';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { ViewContractFreshnessCronJob } from 'src/engine/metadata-modules/view/crons/view-contract-freshness.cron.job';
import { ViewContractFreshnessService } from 'src/engine/metadata-modules/view/services/view-contract-freshness.service';
import { CompleteViewUpsertService } from 'src/engine/metadata-modules/view/tools/services/complete-view-upsert.service';
import { ViewWidgetUpsertService } from 'src/engine/metadata-modules/view/services/view-widget-upsert.service';
import { ViewController } from 'src/engine/metadata-modules/view/controllers/view.controller';
import { ViewContractModule } from 'src/engine/metadata-modules/view/view-contract.module';
import { ViewEntity } from 'src/engine/metadata-modules/view/entities/view.entity';
import { ViewContractBannerResolver } from 'src/engine/metadata-modules/view/resolvers/view-contract-banner.resolver';
import { ViewContractResolver } from 'src/engine/metadata-modules/view/resolvers/view-contract.resolver';
import { ViewResolver } from 'src/engine/metadata-modules/view/resolvers/view.resolver';
import { ViewContractResponsibleOptionService } from 'src/engine/metadata-modules/view/services/view-contract-responsible-option.service';
import { ViewQueryParamsService } from 'src/engine/metadata-modules/view/services/view-query-params.service';
import { ViewToolAccessService } from 'src/engine/metadata-modules/view/tools/services/view-tool-access.service';
import { provideWorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/provide-workspace-scoped-repository';
import { WorkspaceCacheModule } from 'src/engine/workspace-cache/workspace-cache.module';
import { WorkspaceMigrationModule } from 'src/engine/workspace-manager/workspace-migration/workspace-migration.module';

@Module({
  imports: [
    ApplicationTranslationCatalogModule,
    TypeOrmModule.forFeature([ViewEntity, WorkflowEntity, WorkspaceEntity]),
    ViewContractModule,
    ViewPermissionsModule,
    ViewFieldGroupModule,
    ViewFieldModule,
    ApplicationModule,
    PermissionsModule,
    WorkspaceCacheModule,
    WorkspaceMigrationModule,
    WorkspaceManyOrAllFlatEntityMapsCacheModule,
  ],
  controllers: [ViewController],
  providers: [
    CompleteViewUpsertService,
    ViewContractFreshnessCronJob,
    ViewContractFreshnessService,
    ViewContractBannerResolver,
    ViewContractResolver,
    ViewContractResponsibleOptionService,
    ViewResolver,
    ViewToolAccessService,
    ViewQueryParamsService,
    ViewWidgetUpsertService,
    provideWorkspaceScopedRepository(ViewEntity),
    provideWorkspaceScopedRepository(WorkflowEntity),
  ],
  exports: [
    ViewPermissionsModule,
    CompleteViewUpsertService,
    ViewContractFreshnessService,
    ViewQueryParamsService,
    TypeOrmModule.forFeature([ViewEntity]),
  ],
})
export class ViewModule {}
