import { BackfillViewContractsCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795400000002-backfill-view-contracts.command';
import { findHandMadeTeamFlatViews } from 'src/database/commands/upgrade-version-command/2-51/utils/find-hand-made-team-flat-views.util';

jest.mock(
  'src/database/commands/upgrade-version-command/2-51/utils/find-hand-made-team-flat-views.util',
  () => ({ findHandMadeTeamFlatViews: jest.fn() }),
);

const WORKSPACE_ID = 'workspace-id';

const buildCommand = (objectNames: string[]) => {
  const workspaceOrmManager = {
    executeInWorkspaceContext: jest.fn(),
    runInWorkspaceTransaction: jest.fn(),
  };
  const command = new BackfillViewContractsCommand(
    {} as never,
    {
      findWorkspaceTwentyStandardAndCustomApplicationOrThrow: jest
        .fn()
        .mockResolvedValue({
          workspaceCustomFlatApplication: { id: 'custom-app-id' },
        }),
    } as never,
    {
      getOrRecompute: jest.fn().mockResolvedValue({
        flatViewMaps: {},
        flatPageLayoutWidgetMaps: {},
        flatObjectMetadataMaps: {
          byUniversalIdentifier: Object.fromEntries(
            objectNames.map((nameSingular) => [
              `${nameSingular}-universal-id`,
              { nameSingular },
            ]),
          ),
        },
      }),
    } as never,
    workspaceOrmManager as never,
    {} as never,
  );

  return { command, workspaceOrmManager };
};

const run = (command: BackfillViewContractsCommand) =>
  command.runOnWorkspace({
    workspaceId: WORKSPACE_ID,
    options: {},
  } as never);

describe('BackfillViewContractsCommand', () => {
  beforeEach(() => {
    jest.mocked(findHandMadeTeamFlatViews).mockReset();
  });

  it('leaves a workspace with no hand-made team view untouched', async () => {
    jest.mocked(findHandMadeTeamFlatViews).mockReturnValue([]);
    const { command, workspaceOrmManager } = buildCommand([
      'workspaceMember',
      'task',
    ]);

    await run(command);

    expect(workspaceOrmManager.executeInWorkspaceContext).not.toHaveBeenCalled();
  });

  it.each([
    [['task']],
    [['workspaceMember']],
  ])(
    'skips a workspace whose objects are only %j instead of failing the upgrade',
    async (objectNames) => {
      jest
        .mocked(findHandMadeTeamFlatViews)
        .mockReturnValue([{ id: 'view-id' }] as never);
      const { command, workspaceOrmManager } = buildCommand(objectNames);

      await expect(run(command)).resolves.toBeUndefined();
      expect(
        workspaceOrmManager.executeInWorkspaceContext,
      ).not.toHaveBeenCalled();
    },
  );

  it('backfills a workspace that has hand-made team views and both objects', async () => {
    jest
      .mocked(findHandMadeTeamFlatViews)
      .mockReturnValue([{ id: 'view-id' }] as never);
    const { command, workspaceOrmManager } = buildCommand([
      'workspaceMember',
      'task',
    ]);

    await run(command);

    expect(workspaceOrmManager.executeInWorkspaceContext).toHaveBeenCalled();
  });
});
