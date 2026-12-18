import { type WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { AddBettyExplorarSkillCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795100000000-add-betty-explorar-skill.command';
import { type ApplicationService } from 'src/engine/core-modules/application/application.service';
import { type WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { STANDARD_SKILL } from 'src/engine/workspace-manager/twenty-standard-application/constants/standard-skill.constant';
import { type WorkspaceMigrationValidateBuildAndRunService } from 'src/engine/workspace-manager/workspace-migration/services/workspace-migration-validate-build-and-run-service';

const WORKSPACE_ID = '20202020-0000-0000-0000-000000000001';
const STANDARD_APPLICATION_ID = '20202020-0000-0000-0000-0000000000a1';
const BETTY_EXPLORAR_UNIVERSAL_IDENTIFIER =
  STANDARD_SKILL['betty-explorar'].universalIdentifier;

const setup = ({
  existingSkills = [],
}: {
  existingSkills?: { universalIdentifier: string; name: string }[];
} = {}) => {
  const validateBuildAndRunLegacyWorkspaceMigration = jest
    .fn()
    .mockResolvedValue({ status: 'success' });

  const command = new AddBettyExplorarSkillCommand(
    {} as WorkspaceIteratorService,
    {
      findWorkspaceTwentyStandardAndCustomApplicationOrThrow: jest
        .fn()
        .mockResolvedValue({
          twentyStandardFlatApplication: {
            id: STANDARD_APPLICATION_ID,
            universalIdentifier: 'twenty-standard-universal-identifier',
          },
        }),
    } as unknown as ApplicationService,
    {
      getOrRecompute: jest.fn().mockResolvedValue({
        flatSkillMaps: {
          byUniversalIdentifier: Object.fromEntries(
            existingSkills.map((skill) => [skill.universalIdentifier, skill]),
          ),
        },
      }),
    } as unknown as WorkspaceCacheService,
    {
      validateBuildAndRunLegacyWorkspaceMigration,
    } as unknown as WorkspaceMigrationValidateBuildAndRunService,
  );

  return { command, validateBuildAndRunLegacyWorkspaceMigration };
};

describe('AddBettyExplorarSkillCommand', () => {
  it('creates betty-explorar when the workspace does not have it', async () => {
    const { command, validateBuildAndRunLegacyWorkspaceMigration } = setup();

    await command.runOnWorkspace({
      workspaceId: WORKSPACE_ID,
      options: {},
    } as Parameters<typeof command.runOnWorkspace>[0]);

    expect(validateBuildAndRunLegacyWorkspaceMigration).toHaveBeenCalledTimes(
      1,
    );

    const skillOperation =
      validateBuildAndRunLegacyWorkspaceMigration.mock.calls[0][0]
        .allFlatEntityOperationByMetadataName.skill;

    expect(skillOperation.flatEntityToCreate).toHaveLength(1);
    expect(skillOperation.flatEntityToCreate[0].name).toBe('betty-explorar');
    expect(skillOperation.flatEntityToCreate[0].universalIdentifier).toBe(
      BETTY_EXPLORAR_UNIVERSAL_IDENTIFIER,
    );
  });

  it('is a no-op on a second run, once the workspace already has it', async () => {
    const { command, validateBuildAndRunLegacyWorkspaceMigration } = setup({
      existingSkills: [
        {
          universalIdentifier: BETTY_EXPLORAR_UNIVERSAL_IDENTIFIER,
          name: 'betty-explorar',
        },
      ],
    });

    await command.runOnWorkspace({
      workspaceId: WORKSPACE_ID,
      options: {},
    } as Parameters<typeof command.runOnWorkspace>[0]);

    expect(validateBuildAndRunLegacyWorkspaceMigration).not.toHaveBeenCalled();
  });

  it('skips when a different skill already owns the name betty-explorar', async () => {
    const { command, validateBuildAndRunLegacyWorkspaceMigration } = setup({
      existingSkills: [
        {
          universalIdentifier: '20202020-0000-0000-0000-00000000c0de',
          name: 'betty-explorar',
        },
      ],
    });

    await command.runOnWorkspace({
      workspaceId: WORKSPACE_ID,
      options: {},
    } as Parameters<typeof command.runOnWorkspace>[0]);

    expect(validateBuildAndRunLegacyWorkspaceMigration).not.toHaveBeenCalled();
  });

  it('creates the skill once: a second run over the written state changes nothing', async () => {
    const first = setup();

    await first.command.runOnWorkspace({
      workspaceId: WORKSPACE_ID,
      options: {},
    } as Parameters<typeof first.command.runOnWorkspace>[0]);

    const created =
      first.validateBuildAndRunLegacyWorkspaceMigration.mock.calls[0][0]
        .allFlatEntityOperationByMetadataName.skill.flatEntityToCreate[0];

    expect(created.label).toBe('Qué puedo hacer con Betty');

    const second = setup({ existingSkills: [created] });

    await second.command.runOnWorkspace({
      workspaceId: WORKSPACE_ID,
      options: {},
    } as Parameters<typeof second.command.runOnWorkspace>[0]);

    expect(
      second.validateBuildAndRunLegacyWorkspaceMigration,
    ).not.toHaveBeenCalled();
  });

  it('runs no migration in dry run', async () => {
    const { command, validateBuildAndRunLegacyWorkspaceMigration } = setup();

    await command.runOnWorkspace({
      workspaceId: WORKSPACE_ID,
      options: { dryRun: true },
    } as Parameters<typeof command.runOnWorkspace>[0]);

    expect(validateBuildAndRunLegacyWorkspaceMigration).not.toHaveBeenCalled();
  });
});
