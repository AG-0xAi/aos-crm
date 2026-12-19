import { type WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { UnlistRegistrySyncedRegistrationsCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795200000000-unlist-registry-synced-registrations.command';

const setup = ({ markerExists }: { markerExists: boolean }) => {
  const query = jest.fn(async (sql: string) => {
    if (sql.includes('SELECT 1')) {
      return markerExists ? [{ '?column?': 1 }] : [];
    }

    if (sql.includes('UPDATE')) {
      return [[{ id: 'reg-1' }, { id: 'reg-2' }], 2];
    }

    return [];
  });
  const dataSource = {
    transaction: async (callback: (manager: unknown) => Promise<void>) =>
      callback({ query }),
  };
  const command = new UnlistRegistrySyncedRegistrationsCommand(
    {} as WorkspaceIteratorService,
    dataSource as never,
  );

  return { command, query };
};

const run = (
  command: UnlistRegistrySyncedRegistrationsCommand,
  options: Record<string, unknown> = {},
) =>
  command.runOnWorkspace({
    workspaceId: 'ws-1',
    options,
    dataSource: {} as never,
    index: 0,
    total: 1,
  } as never);

describe('UnlistRegistrySyncedRegistrationsCommand', () => {
  it('unlists only ownerless listed NPM registrations and records their ids', async () => {
    const { command, query } = setup({ markerExists: false });

    await run(command);

    const update = query.mock.calls.find(([sql]) =>
      sql.includes('UPDATE'),
    )?.[0] as string;

    expect(update).toContain(`"sourceType" = 'npm'`);
    expect(update).toContain(`"isListed" = true`);
    expect(update).toContain(`"ownerWorkspaceId" IS NULL`);
    expect(update).not.toMatch(/tarball/i);

    const insert = query.mock.calls.find(([sql]) =>
      sql.includes('INSERT'),
    ) as unknown as [string, string[]];

    expect(JSON.parse(insert[1][1])).toEqual(['reg-1', 'reg-2']);
  });

  it('does nothing when the marker already exists (runs once)', async () => {
    const { command, query } = setup({ markerExists: true });

    await run(command);

    expect(query).toHaveBeenCalledTimes(1);
  });

  it('touches nothing on dry run', async () => {
    const { command, query } = setup({ markerExists: false });

    await run(command, { dryRun: true });

    expect(query).not.toHaveBeenCalled();
  });
});
