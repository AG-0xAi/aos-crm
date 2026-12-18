import { Command } from 'nest-commander';
import { isDefined } from 'twenty-shared/utils';

import { ProvisionedWorkspaceCommandRunner } from 'src/database/commands/command-runners/provisioned-workspace.command-runner';
import { WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { type RunOnWorkspaceArgs } from 'src/database/commands/command-runners/workspace.command-runner';
import { ApplicationService } from 'src/engine/core-modules/application/application.service';
import { RegisteredWorkspaceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-workspace-command.decorator';
import { findFlatEntityByUniversalIdentifier } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-universal-identifier.util';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { STANDARD_SKILL } from 'src/engine/workspace-manager/twenty-standard-application/constants/standard-skill.constant';
import { computeTwentyStandardApplicationAllFlatEntityMaps } from 'src/engine/workspace-manager/twenty-standard-application/utils/twenty-standard-application-all-flat-entity-maps.constant';
import { WorkspaceMigrationValidateBuildAndRunService } from 'src/engine/workspace-manager/workspace-migration/services/workspace-migration-validate-build-and-run-service';

const BETTY_EXPLORAR_UNIVERSAL_IDENTIFIER =
  STANDARD_SKILL['betty-explorar'].universalIdentifier;

@RegisteredWorkspaceCommand('2.51.0', 1795100000000)
@Command({
  name: 'upgrade:2-51:add-betty-explorar-skill',
  description:
    'Add the betty-explorar standard skill ("Qué puedo hacer con Betty") to workspaces created before it existed',
})
export class AddBettyExplorarSkillCommand extends ProvisionedWorkspaceCommandRunner {
  constructor(
    protected readonly workspaceIteratorService: WorkspaceIteratorService,
    private readonly applicationService: ApplicationService,
    private readonly workspaceCacheService: WorkspaceCacheService,
    private readonly workspaceMigrationValidateBuildAndRunService: WorkspaceMigrationValidateBuildAndRunService,
  ) {
    super(workspaceIteratorService);
  }

  override async runOnWorkspace({
    workspaceId,
    options,
  }: RunOnWorkspaceArgs): Promise<void> {
    const { flatSkillMaps: existingFlatSkillMaps } =
      await this.workspaceCacheService.getOrRecompute(workspaceId, [
        'flatSkillMaps',
      ]);

    if (
      isDefined(
        existingFlatSkillMaps.byUniversalIdentifier[
          BETTY_EXPLORAR_UNIVERSAL_IDENTIFIER
        ],
      )
    ) {
      this.logger.log(
        `Workspace ${workspaceId} already has betty-explorar, skipping`,
      );

      return;
    }

    const takenNames = new Set(
      Object.values(existingFlatSkillMaps.byUniversalIdentifier)
        .filter(isDefined)
        .map((skill) => skill.name),
    );

    if (takenNames.has('betty-explorar')) {
      this.logger.warn(
        `Workspace ${workspaceId} already has a skill named betty-explorar; skipping`,
      );

      return;
    }

    const { twentyStandardFlatApplication } =
      await this.applicationService.findWorkspaceTwentyStandardAndCustomApplicationOrThrow(
        { workspaceId },
      );

    const { allFlatEntityMaps: standardAllFlatEntityMaps } =
      computeTwentyStandardApplicationAllFlatEntityMaps({
        now: new Date().toISOString(),
        workspaceId,
        twentyStandardApplicationId: twentyStandardFlatApplication.id,
      });

    const bettyExplorarStandardSkill = findFlatEntityByUniversalIdentifier({
      universalIdentifier: BETTY_EXPLORAR_UNIVERSAL_IDENTIFIER,
      flatEntityMaps: standardAllFlatEntityMaps.flatSkillMaps,
    });

    if (!isDefined(bettyExplorarStandardSkill)) {
      throw new Error('betty-explorar standard skill missing from the catalog');
    }

    if (options.dryRun) {
      this.logger.log(
        `[DRY RUN] Workspace ${workspaceId}: would create the betty-explorar skill`,
      );

      return;
    }

    const validateAndBuildResult =
      await this.workspaceMigrationValidateBuildAndRunService.validateBuildAndRunLegacyWorkspaceMigration(
        {
          allFlatEntityOperationByMetadataName: {
            skill: {
              flatEntityToCreate: [bettyExplorarStandardSkill],
              flatEntityToDelete: [],
              flatEntityToUpdate: [],
            },
          },
          workspaceId,
          applicationUniversalIdentifier:
            twentyStandardFlatApplication.universalIdentifier,
        },
      );

    if (validateAndBuildResult.status === 'fail') {
      this.logger.error(
        `Failed to add betty-explorar skill:\n${JSON.stringify(validateAndBuildResult, null, 2)}`,
      );

      throw new Error(`Failed to add betty-explorar skill for workspace ${workspaceId}`);
    }

    this.logger.log(`Workspace ${workspaceId}: created the betty-explorar skill`);
  }
}
