import { Module } from '@nestjs/common';

import { WorkspaceIteratorModule } from 'src/database/commands/command-runners/workspace-iterator.module';
import { AddViewContractFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-instance-command-fast-1795400000000-add-view-contract';
import { AddViewContractTaskFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-instance-command-fast-1795600000000-add-view-contract-task';
import { FileSettledAgentChatThreadsCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1792612809770-file-settled-agent-chat-threads.command';
import { DeleteConnectedAccountsOutsideProviderScopeCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1792675225627-delete-connected-accounts-outside-provider-scope.command';
import { AddAgentChatChannelsCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1792686629823-add-agent-chat-channels.command';
import { BackfillStandardApplicationDefaultRoleCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1792741864752-backfill-standard-application-default-role.command';
import { MigrateRichTextToTiptapCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1792748448862-migrate-rich-text-to-tiptap.command';
import { BackfillWorkspaceCustomApplicationDefaultRoleCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1792755720300-backfill-workspace-custom-application-default-role.command';
import { AddBettyGuiaSkillCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1794567508947-add-betty-guia-skill.command';
import { AddConectarCorreoSkillCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1794643160842-add-conectar-correo-skill.command';
import { UpdateBettyGuiaSkillContentCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1794590000000-update-betty-guia-skill-content.command';
import { OfferFinanzasInBettyGuiaSkillCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1794990000000-offer-finanzas-in-betty-guia-skill.command';
import { AddBettyExplorarSkillCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795100000000-add-betty-explorar-skill.command';
import { AddExplorePointerToBettyGuiaSkillCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795100000001-add-explore-pointer-to-betty-guia-skill.command';
import { UnlistRegistrySyncedRegistrationsCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795200000000-unlist-registry-synced-registrations.command';
import { BackfillApplicationRegistrationAvailabilityCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795300000001-backfill-application-registration-availability.command';
import { AddViewContractTableCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795400000001-add-view-contract-table.command';
import { BackfillViewContractsCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795400000002-backfill-view-contracts.command';
import { AdoptViewContractTasksCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795600000001-adopt-view-contract-tasks.command';
import { AskForViewContractInSkillsCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1798164714000-ask-for-view-contract-in-skills.command';
import { ApplicationModule } from 'src/engine/core-modules/application/application.module';
import { ConnectedAccountMetadataModule } from 'src/engine/metadata-modules/connected-account/connected-account-metadata.module';
import { WorkspaceCacheModule } from 'src/engine/workspace-cache/workspace-cache.module';
import { WorkspaceMigrationModule } from 'src/engine/workspace-manager/workspace-migration/workspace-migration.module';

@Module({
  imports: [
    ApplicationModule,
    ConnectedAccountMetadataModule,
    WorkspaceCacheModule,
    WorkspaceIteratorModule,
    WorkspaceMigrationModule,
  ],
  providers: [
    AddViewContractFastInstanceCommand,
    AddViewContractTaskFastInstanceCommand,
    FileSettledAgentChatThreadsCommand,
    DeleteConnectedAccountsOutsideProviderScopeCommand,
    AddAgentChatChannelsCommand,
    BackfillStandardApplicationDefaultRoleCommand,
    MigrateRichTextToTiptapCommand,
    BackfillWorkspaceCustomApplicationDefaultRoleCommand,
    AddBettyGuiaSkillCommand,
    UpdateBettyGuiaSkillContentCommand,
    AddConectarCorreoSkillCommand,
    OfferFinanzasInBettyGuiaSkillCommand,
    AddBettyExplorarSkillCommand,
    AddExplorePointerToBettyGuiaSkillCommand,
    UnlistRegistrySyncedRegistrationsCommand,
    BackfillApplicationRegistrationAvailabilityCommand,
    AddViewContractTableCommand,
    BackfillViewContractsCommand,
    AdoptViewContractTasksCommand,
    AskForViewContractInSkillsCommand,
  ],
})
export class V2_51_UpgradeVersionCommandModule {}
