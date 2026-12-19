import { type WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import {
  BACKFILL_AVAILABILITY_MARKER_KEY,
  BackfillApplicationRegistrationAvailabilityCommand,
  FINANZAS_APPLICATION_UNIVERSAL_IDENTIFIER,
  REVERT_BACKFILL_AVAILABILITY_SQL,
  type AvailabilityBackfillRow,
} from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795300000001-backfill-application-registration-availability.command';

const row = (
  id: string,
  overrides: Partial<AvailabilityBackfillRow> = {},
): AvailabilityBackfillRow => ({
  id,
  availability: 'NONE',
  isListed: false,
  sourceType: 'npm',
  universalIdentifier: `uid-${id}`,
  ...overrides,
});

const betaRows: AvailabilityBackfillRow[] = [
  row('listed-npm', { isListed: true }),
  row('listed-oauth', { isListed: true, sourceType: 'oauth_only' }),
  row('finanzas', {
    sourceType: 'tarball',
    universalIdentifier: FINANZAS_APPLICATION_UNIVERSAL_IDENTIFIER,
  }),
  row('unlisted-npm-1'),
  row('unlisted-npm-2'),
  row('other-tarball', { sourceType: 'tarball' }),
  row('finanzas-id-but-npm', {
    universalIdentifier: FINANZAS_APPLICATION_UNIVERSAL_IDENTIFIER,
  }),
];

const setup = ({
  markerExists,
  rows = betaRows,
}: {
  markerExists: boolean;
  rows?: AvailabilityBackfillRow[];
}) => {
  const query = jest.fn(async (sql: string) => {
    if (sql.startsWith('SELECT 1')) {
      return markerExists ? [{ '?column?': 1 }] : [];
    }

    if (sql.startsWith('SELECT "id"')) {
      return rows;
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

const updatesOf = (query: jest.Mock) =>
  (query.mock.calls as unknown as [string, unknown[]][])
    .filter(([sql]) => sql.startsWith('UPDATE'))
    .map(([, params]) => params as [string, string[]]);

describe('BackfillApplicationRegistrationAvailabilityCommand', () => {
  it('creates the schema before it reads or changes any registration', async () => {
    const { command, query } = setup({ markerExists: false });

    await run(command);

    const statements = sqlOf(query);

    expect(statements[0]).toContain('ADD COLUMN IF NOT EXISTS "availability"');
    expect(
      statements.some((sql) =>
        sql.includes(
          'CREATE TABLE IF NOT EXISTS "core"."applicationRegistrationGrant"',
        ),
      ),
    ).toBe(true);
  });

  it('sets ALL on listed registrations and the Finanzas tarball only, and leaves the rest NONE', async () => {
    const { command, query } = setup({ markerExists: false });

    await run(command);

    expect(updatesOf(query)).toEqual([
      ['ALL', ['listed-npm', 'listed-oauth', 'finanzas']],
    ]);
  });

  it('sets NONE on a row that was not NONE and is neither listed nor Finanzas', async () => {
    const { command, query } = setup({
      markerExists: false,
      rows: [
        row('operator-set', { availability: 'GRANTED' }),
        row('listed-npm', { isListed: true }),
      ],
    });

    await run(command);

    expect(updatesOf(query)).toEqual([
      ['ALL', ['listed-npm']],
      ['NONE', ['operator-set']],
    ]);
  });

  it('keeps the id and previous value of every row it changed in the marker', async () => {
    const { command, query } = setup({
      markerExists: false,
      rows: [
        row('operator-set', { availability: 'GRANTED' }),
        row('listed-npm', { isListed: true }),
        row('untouched'),
      ],
    });

    await run(command);

    const insert = (query.mock.calls as unknown as [string, string[]][]).find(
      ([sql]) => sql.startsWith('INSERT'),
    ) as [string, string[]];

    expect(insert[1][0]).toBe(BACKFILL_AVAILABILITY_MARKER_KEY);
    expect(JSON.parse(insert[1][1])).toEqual([
      { id: 'operator-set', availability: 'GRANTED' },
      { id: 'listed-npm', availability: 'NONE' },
    ]);
  });

  it('documents a revert that reads the marker id and previous value back', () => {
    expect(REVERT_BACKFILL_AVAILABILITY_SQL).toContain(
      `kv."key" = '${BACKFILL_AVAILABILITY_MARKER_KEY}'`,
    );
    expect(REVERT_BACKFILL_AVAILABILITY_SQL).toContain(
      'jsonb_to_recordset(kv."value") AS p("id" uuid, "availability" text)',
    );
    expect(REVERT_BACKFILL_AVAILABILITY_SQL).toContain(
      'SET "availability" = p."availability"',
    );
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
