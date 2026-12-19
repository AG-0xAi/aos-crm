import { randomUUID } from 'node:crypto';

import {
  BACKFILL_AVAILABILITY_MARKER_KEY,
  BackfillApplicationRegistrationAvailabilityCommand,
  FINANZAS_APPLICATION_UNIVERSAL_IDENTIFIER,
} from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795300000001-backfill-application-registration-availability.command';
import { SEED_APPLE_WORKSPACE_ID } from 'src/engine/workspace-manager/dev-seeder/core/constants/seeder-workspaces.constant';

// CRM-065: the schema and the defaults arrive through a workspace step, so an
// instance whose cursor is past the 2.51 workspace block still gets them. The
// step is run on the real database against rows built the way the beta has
// them: before availability existed everything defaulted to NONE.
describe('2-51 workspace command 1795300000001 - BackfillApplicationRegistrationAvailabilityCommand (integration)', () => {
  let command: BackfillApplicationRegistrationAvailabilityCommand;
  const createdIds: string[] = [];
  let finanzasId: string | undefined;
  let savedMarker: { value: unknown; type: string } | undefined;

  const insertRegistration = async ({
    sourceType,
    isListed,
    universalIdentifier = randomUUID(),
  }: {
    sourceType: string;
    isListed: boolean;
    universalIdentifier?: string;
  }): Promise<string> => {
    const [{ id }] = await globalThis.testDataSource.query(
      `INSERT INTO "core"."applicationRegistration"
         ("universalIdentifier", name, "oAuthClientId", "sourceType", "isListed", availability)
       VALUES ($1, 'Availability backfill test', $2, $3, $4, 'NONE')
       RETURNING id`,
      [universalIdentifier, randomUUID(), sourceType, isListed],
    );

    createdIds.push(id);

    return id;
  };

  const availabilityOf = async (id: string): Promise<string> => {
    const [{ availability }] = await globalThis.testDataSource.query(
      `SELECT availability FROM "core"."applicationRegistration" WHERE id = $1`,
      [id],
    );

    return availability;
  };

  const run = () =>
    command.runOnWorkspace({
      workspaceId: SEED_APPLE_WORKSPACE_ID,
      options: {},
      dataSource: globalThis.testDataSource,
      index: 0,
      total: 1,
    } as never);

  beforeAll(async () => {
    command = new BackfillApplicationRegistrationAvailabilityCommand(
      {} as never,
      globalThis.testDataSource,
    );

    const markers = await globalThis.testDataSource.query(
      `SELECT value, type FROM "core"."keyValuePair" WHERE key = $1`,
      [BACKFILL_AVAILABILITY_MARKER_KEY],
    );

    savedMarker = markers[0];

    await globalThis.testDataSource.query(
      `DELETE FROM "core"."keyValuePair" WHERE key = $1`,
      [BACKFILL_AVAILABILITY_MARKER_KEY],
    );
  });

  afterAll(async () => {
    await globalThis.testDataSource.query(
      `DELETE FROM "core"."keyValuePair" WHERE key = $1`,
      [BACKFILL_AVAILABILITY_MARKER_KEY],
    );

    if (savedMarker !== undefined) {
      await globalThis.testDataSource.query(
        `INSERT INTO "core"."keyValuePair" ("key", "value", "type") VALUES ($1, $2::jsonb, $3)`,
        [
          BACKFILL_AVAILABILITY_MARKER_KEY,
          JSON.stringify(savedMarker.value),
          savedMarker.type,
        ],
      );
    }

    for (const id of createdIds) {
      await globalThis.testDataSource.query(
        `DELETE FROM "core"."applicationRegistration" WHERE id = $1`,
        [id],
      );
    }
  });

  it('gives ALL to listed registrations and the Finanzas tarball, NONE to the rest, once', async () => {
    const listedNpm = await insertRegistration({
      sourceType: 'npm',
      isListed: true,
    });
    const unlistedNpm = await insertRegistration({
      sourceType: 'npm',
      isListed: false,
    });
    const customTarball = await insertRegistration({
      sourceType: 'tarball',
      isListed: false,
    });

    const existingFinanzas = await globalThis.testDataSource.query(
      `SELECT id FROM "core"."applicationRegistration" WHERE "universalIdentifier" = $1`,
      [FINANZAS_APPLICATION_UNIVERSAL_IDENTIFIER],
    );

    finanzasId =
      existingFinanzas[0]?.id ??
      (await insertRegistration({
        sourceType: 'tarball',
        isListed: false,
        universalIdentifier: FINANZAS_APPLICATION_UNIVERSAL_IDENTIFIER,
      }));

    await run();

    expect(await availabilityOf(listedNpm)).toBe('ALL');
    expect(await availabilityOf(unlistedNpm)).toBe('NONE');
    expect(await availabilityOf(customTarball)).toBe('NONE');
    expect(await availabilityOf(finanzasId as string)).toBe('ALL');

    const lateUpload = await insertRegistration({
      sourceType: 'tarball',
      isListed: true,
    });

    await run();

    expect(await availabilityOf(lateUpload)).toBe('NONE');
  });
});
