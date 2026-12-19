import { type WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import {
  BackfillApplicationRegistrationAvailabilityCommand,
  FINANZAS_APPLICATION_UNIVERSAL_IDENTIFIER,
} from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795300000001-backfill-application-registration-availability.command';

const setup = ({ markerExists }: { markerExists: boolean }) => {
  const query = jest.fn(async (sql: string) => {
    if (sql.startsWith('SELECT 1')) {
      return markerExists ? [{ '?column?': 1 }] : [];
    }

    if (sql.startsWith('UPDATE')) {
      return [[{ id: 'reg-1' }, { id: 'reg-2' }], 2];
    }

    return [];
  });
  const dataSource = {
    transaction: async (callback: (manager: unknown) => Promise<void>) =>
      callback({ query }),
  };
  const command = new BackfillApplicationRegistrationAvailabilityCommand(
    {} as WorkspaceIteratorService,
    dataSource as never,
  );

  return { command, query };
};

const run = (
  command: BackfillApplicationRegistrationAvailabilityCommand,
  options: Record<string, unknown> = {},
) =>
  command.runOnWorkspace({
    workspaceId: 'ws-1',
    options,
    dataSource: {} as never,
    index: 0,
    total: 1,
  } as never);

const sqlOf = (query: jest.Mock) =>
  query.mock.calls.map(([sql]) => sql as string);

describe('BackfillApplicationRegistrationAvailabilityCommand', () => {
  it('creates the schema, then sets ALL on listed registrations and the Finanzas tarball only', async () => {
    const { command, query } = setup({ markerExists: false });

    await run(command);

    const statements = sqlOf(query);

    expect(statements[0]).toContain('ADD COLUMN IF NOT EXISTS "availability"');
    expect(
      statements.some((sql) =>
        sql.includes('CREATE TABLE IF NOT EXISTS "core"."applicationRegistrationGrant"'),
      ),
    ).toBe(true);

    const update = query.mock.calls.find(([sql]) =>
      sql.startsWith('UPDATE'),
    ) as unknown as [string, string[]];

    expect(update[0]).toContain(`SET "availability" = 'ALL'`);
    expect(update[0]).toContain(`"isListed" = true`);
    expect(update[0]).toContain(`"sourceType" = 'tarball'`);
    expect(update[1]).toEqual([FINANZAS_APPLICATION_UNIVERSAL_IDENTIFIER]);

    const insert = query.mock.calls.find(([sql]) =>
      sql.startsWith('INSERT'),
    ) as unknown as [string, string[]];

    expect(JSON.parse(insert[1][1])).toEqual(['reg-1', 'reg-2']);
  });

  it('does not touch availability again once the marker exists, but keeps the schema idempotent', async () => {
    const { command, query } = setup({ markerExists: true });

    await run(command);

    expect(sqlOf(query).some((sql) => sql.startsWith('UPDATE'))).toBe(false);
    expect(sqlOf(query).some((sql) => sql.startsWith('INSERT'))).toBe(false);
  });

  it('touches nothing on dry run', async () => {
    const { command, query } = setup({ markerExists: false });

    await run(command, { dryRun: true });

    expect(query).not.toHaveBeenCalled();
  });
});
