import { AddApplicationRegistrationAvailabilityFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-instance-command-fast-1795300000000-add-application-registration-availability';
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
  const query = jest.fn(async (sql: string, params?: unknown[]) => {
    if (sql.startsWith('DELETE FROM "core"."keyValuePair"')) {
      markerExists = params?.[0] !== BACKFILL_AVAILABILITY_MARKER_KEY;
    }

    if (sql.startsWith('INSERT INTO "core"."keyValuePair"')) {
      markerExists = true;
    }

    if (sql.startsWith('SELECT 1')) {
      return markerExists ? [{ '?column?': 1 }] : [];
    }

    if (sql.startsWith('SELECT "id"')) {
      return rows;
    }

    if (sql.includes('INTO "core"."applicationRegistrationAccess"')) {
      return (params?.[0] as string[]).map((id) => ({
        applicationRegistrationId: id,
      }));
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

const callsOf = (query: jest.Mock, fragment: string) =>
  (query.mock.calls as unknown as [string, unknown[]][]).filter(([sql]) =>
    sql.includes(fragment),
  );

const accessInsertsOf = (query: jest.Mock) =>
  callsOf(query, 'INTO "core"."applicationRegistrationAccess"');

describe('BackfillApplicationRegistrationAvailabilityCommand', () => {
  it('takes the lock, then creates the tables before it reads or changes any registration, and adds no column', async () => {
    const { command, query } = setup({ markerExists: false });

    await run(command);

    const statements = sqlOf(query);

    expect(statements[0]).toContain('pg_advisory_xact_lock');
    expect(
      statements[1].startsWith(
        'CREATE TABLE IF NOT EXISTS "core"."applicationRegistrationAccess"',
      ),
    ).toBe(true);
    expect(
      statements.some((sql) =>
        sql.includes(
          'CREATE TABLE IF NOT EXISTS "core"."applicationRegistrationGrant"',
        ),
      ),
    ).toBe(true);
    expect(statements.some((sql) => sql.includes('ALTER TABLE'))).toBe(false);
    expect(
      statements.some((sql) => sql.startsWith('UPDATE')),
    ).toBe(false);
  });

  it('writes an ALL row for the Finanzas tarball only; listed ones are ALL by default and the rest get no row', async () => {
    const { command, query } = setup({ markerExists: false });

    await run(command);

    const inserts = accessInsertsOf(query);

    expect(inserts).toHaveLength(1);
    expect(inserts[0][1]).toEqual([['finanzas']]);
    expect(inserts[0][0]).toContain(`'ALL'`);
    expect(inserts[0][0]).toContain('ON CONFLICT');
  });

  it('takes a transaction advisory lock before it checks the marker', async () => {
    const { command, query } = setup({ markerExists: false });

    await run(command);

    const statements = sqlOf(query);
    const lock = statements.findIndex((sql) =>
      sql.includes('pg_advisory_xact_lock'),
    );
    const check = statements.findIndex((sql) => sql.startsWith('SELECT 1'));

    expect(lock).toBeGreaterThan(-1);
    expect(lock).toBeLessThan(check);
  });

  it('writes no access row when there is no Finanzas tarball', async () => {
    const { command, query } = setup({
      markerExists: false,
      rows: [row('listed-npm', { isListed: true }), row('operator-set')],
    });

    await run(command);

    expect(accessInsertsOf(query)).toHaveLength(0);
    expect(
      JSON.parse(callsOf(query, 'INTO "core"."keyValuePair"')[0][1][1] as string),
    ).toEqual([]);
  });

  it('keeps the ids it wrote in the marker', async () => {
    const { command, query } = setup({
      markerExists: false,
      rows: [
        row('listed-npm', { isListed: true }),
        row('untouched'),
        row('finanzas', {
          sourceType: 'tarball',
          universalIdentifier: FINANZAS_APPLICATION_UNIVERSAL_IDENTIFIER,
        }),
      ],
    });

    await run(command);

    const [marker] = callsOf(query, 'INTO "core"."keyValuePair"');

    expect(marker[1][0]).toBe(BACKFILL_AVAILABILITY_MARKER_KEY);
    expect(JSON.parse(marker[1][1] as string)).toEqual([
      'finanzas',
    ]);
  });

  it('documents a revert that deletes the access rows listed in the marker', () => {
    expect(REVERT_BACKFILL_AVAILABILITY_SQL).toContain(
      `kv."key" = '${BACKFILL_AVAILABILITY_MARKER_KEY}'`,
    );
    expect(REVERT_BACKFILL_AVAILABILITY_SQL).toContain(
      'DELETE FROM "core"."applicationRegistrationAccess"',
    );
    expect(REVERT_BACKFILL_AVAILABILITY_SQL).toContain(
      'jsonb_array_elements_text(kv."value")',
    );
    expect(REVERT_BACKFILL_AVAILABILITY_SQL).toContain(
      'a."applicationRegistrationId" = written."id"::uuid',
    );
  });

  it('writes nothing again once the marker exists, but keeps the schema idempotent', async () => {
    const { command, query } = setup({ markerExists: true });

    await run(command);

    expect(accessInsertsOf(query)).toHaveLength(0);
    expect(callsOf(query, 'INTO "core"."keyValuePair"')).toHaveLength(0);
    expect(sqlOf(query)[0]).toContain('pg_advisory_xact_lock');
    expect(sqlOf(query)[1]).toContain('CREATE TABLE IF NOT EXISTS');
  });

  it('touches nothing on dry run', async () => {
    const { command, query } = setup({ markerExists: false });

    await run(command, { dryRun: true });

    expect(query).not.toHaveBeenCalled();
  });

  it('runs the backfill again after a down and an up', async () => {
    const { command, query } = setup({ markerExists: false });
    const instanceCommand =
      new AddApplicationRegistrationAvailabilityFastInstanceCommand();

    await run(command);
    await run(command);

    expect(accessInsertsOf(query)).toHaveLength(1);

    await instanceCommand.down({ query } as never);
    await instanceCommand.up({ query } as never);
    await run(command);

    expect(accessInsertsOf(query)).toHaveLength(2);
  });
});
