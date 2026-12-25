import { type WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { AskForViewContractInSkillsCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1798164714000-ask-for-view-contract-in-skills.command';
import { type ApplicationService } from 'src/engine/core-modules/application/application.service';
import { type WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { STANDARD_SKILL } from 'src/engine/workspace-manager/twenty-standard-application/constants/standard-skill.constant';
import { type WorkspaceMigrationValidateBuildAndRunService } from 'src/engine/workspace-manager/workspace-migration/services/workspace-migration-validate-build-and-run-service';

const WORKSPACE_ID = '20202020-0000-0000-0000-000000000001';
const STALE_CONTENT = '__STALE_PLACEHOLDER__';
const SKILL_NAMES = [
  'view-building',
  'dashboard-building',
  'workflow-building',
  'workspace-demo-seeding',
] as const;

type SkillFixture = {
  universalIdentifier: string;
  name: string;
  content: string;
};

const buildSkill = (
  name: keyof typeof STANDARD_SKILL,
  content = STALE_CONTENT,
): SkillFixture => ({
  universalIdentifier: STANDARD_SKILL[name].universalIdentifier,
  name,
  content,
});

const runCommand = async (skills: SkillFixture[], dryRun = false) => {
  const runMigration = jest.fn().mockResolvedValue({ status: 'success' });
  const command = new AskForViewContractInSkillsCommand(
    {} as WorkspaceIteratorService,
    {
      findWorkspaceTwentyStandardAndCustomApplicationOrThrow: jest
        .fn()
        .mockResolvedValue({
          twentyStandardFlatApplication: {
            id: '20202020-0000-0000-0000-0000000000a1',
            universalIdentifier: 'standard-application',
          },
        }),
    } as unknown as ApplicationService,
    {
      getOrRecompute: jest.fn().mockResolvedValue({
        flatSkillMaps: {
          byUniversalIdentifier: Object.fromEntries(
            skills.map((skill) => [skill.universalIdentifier, skill]),
          ),
        },
      }),
    } as unknown as WorkspaceCacheService,
    {
      validateBuildAndRunLegacyWorkspaceMigration: runMigration,
    } as unknown as WorkspaceMigrationValidateBuildAndRunService,
  );

  await command.runOnWorkspace({
    workspaceId: WORKSPACE_ID,
    options: { dryRun },
  } as Parameters<typeof command.runOnWorkspace>[0]);

  const updatedSkills: SkillFixture[] =
    runMigration.mock.calls[0]?.[0].allFlatEntityOperationByMetadataName.skill
      .flatEntityToUpdate ?? [];

  return { runMigration, updatedSkills };
};

describe('AskForViewContractInSkillsCommand', () => {
  it('rewrites only its four skills, and a second run changes nothing', async () => {
    const { updatedSkills } = await runCommand([
      ...SKILL_NAMES.map((name) => buildSkill(name)),
      buildSkill('data-manipulation'),
    ]);

    expect(updatedSkills.map(({ name }) => name)).toEqual([...SKILL_NAMES]);

    const [viewBuilding, dashboardBuilding, workflowBuilding, demoSeeding] =
      updatedSkills.map(({ content }) => content);

    for (const toolName of [
      'update_view',
      'get_view',
      'set_view_contract',
      'get_view_contract',
      'list_views_by_event',
    ]) {
      expect(viewBuilding).toContain(`- ${toolName} - `);
    }

    expect(viewBuilding).toContain(
      'ALWAYS ask the user for the contract before publishing a team view',
    );
    expect(viewBuilding).toContain('**INCOMPLETE** means');
    expect(dashboardBuilding).toContain(
      'Ask for the view contract before sharing the view',
    );
    expect(workflowBuilding).toContain('list_views_by_event');
    expect(demoSeeding).toContain(
      'without a view contract it fails with VIEW_CONTRACT_REQUIRED',
    );

    const { runMigration } = await runCommand(updatedSkills);

    expect(runMigration).not.toHaveBeenCalled();
  });

  it('updates only the skills whose content drifted', async () => {
    const { updatedSkills: currentSkills } = await runCommand(
      SKILL_NAMES.map((name) => buildSkill(name)),
    );
    const { updatedSkills } = await runCommand([
      buildSkill('view-building'),
      ...currentSkills.slice(1),
    ]);

    expect(updatedSkills.map(({ name }) => name)).toEqual(['view-building']);
  });

  it('skips a workspace without the skills', async () => {
    const { runMigration } = await runCommand([]);

    expect(runMigration).not.toHaveBeenCalled();
  });

  it('writes nothing in dry run', async () => {
    const { runMigration } = await runCommand(
      SKILL_NAMES.map((name) => buildSkill(name)),
      true,
    );

    expect(runMigration).not.toHaveBeenCalled();
  });
});
