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

const SKILL_NAMES = [
  'view-building',
  'dashboard-building',
  'workflow-building',
  'workspace-demo-seeding',
] as const;

@RegisteredWorkspaceCommand('2.51.0', 1795500000001)
@Command({
  name: 'upgrade:2-51:ask-for-view-contract-in-skills',
  description:
    'Rewrite the content of the view-building, dashboard-building, workflow-building and workspace-demo-seeding standard skills in workspaces that already have them, so they take the view contract into account',
})
export class AskForViewContractInSkillsCommand extends ProvisionedWorkspaceCommandRunner {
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

    const skillsToUpdate = SKILL_NAMES.flatMap((skillName) => {
      const { universalIdentifier } = STANDARD_SKILL[skillName];
      const standardSkill = findFlatEntityByUniversalIdentifier({
        universalIdentifier,
        flatEntityMaps: standardAllFlatEntityMaps.flatSkillMaps,
      });

      if (!isDefined(standardSkill)) {
        throw new Error(`${skillName} standard skill missing from the catalog`);
      }

      const existingSkill =
        existingFlatSkillMaps.byUniversalIdentifier[universalIdentifier];

      return isDefined(existingSkill) &&
        existingSkill.content !== standardSkill.content
        ? [{ ...existingSkill, content: standardSkill.content }]
        : [];
    });

    if (skillsToUpdate.length === 0) {
      this.logger.log(
        `Workspace ${workspaceId}: skills already up to date, skipping`,
      );

      return;
    }

    const updatedSkillNames = skillsToUpdate.map(({ name }) => name).join(', ');

    if (options.dryRun) {
      this.logger.log(
        `[DRY RUN] Workspace ${workspaceId}: would update the content of ${updatedSkillNames}`,
      );

      return;
    }

    const validateAndBuildResult =
      await this.workspaceMigrationValidateBuildAndRunService.validateBuildAndRunLegacyWorkspaceMigration(
        {
          allFlatEntityOperationByMetadataName: {
            skill: {
              flatEntityToCreate: [],
              flatEntityToDelete: [],
              flatEntityToUpdate: skillsToUpdate,
            },
          },
          workspaceId,
          applicationUniversalIdentifier:
            twentyStandardFlatApplication.universalIdentifier,
        },
      );

    if (validateAndBuildResult.status === 'fail') {
      this.logger.error(
        `Failed to update the skills content:\n${JSON.stringify(validateAndBuildResult, null, 2)}`,
      );

      throw new Error(
        `Failed to update the skills content for workspace ${workspaceId}`,
      );
    }

    this.logger.log(
      `Workspace ${workspaceId}: updated the content of ${updatedSkillNames}`,
    );
  }
}
