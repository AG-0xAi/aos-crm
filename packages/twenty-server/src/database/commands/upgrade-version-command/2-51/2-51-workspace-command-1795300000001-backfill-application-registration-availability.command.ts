import { InjectDataSource } from '@nestjs/typeorm';

import { Command } from 'nest-commander';
import { DataSource } from 'typeorm';

import { ProvisionedWorkspaceCommandRunner } from 'src/database/commands/command-runners/provisioned-workspace.command-runner';
import { WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { type RunOnWorkspaceArgs } from 'src/database/commands/command-runners/workspace.command-runner';
import { addApplicationRegistrationAvailabilitySchema } from 'src/database/commands/upgrade-version-command/2-51/utils/add-application-registration-availability-schema.util';
import { RegisteredWorkspaceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-workspace-command.decorator';

export const BACKFILL_AVAILABILITY_MARKER_KEY =
  'betty.backfill-application-registration-availability';

export const FINANZAS_APPLICATION_UNIVERSAL_IDENTIFIER =
  'e591c455-b58d-471b-9b56-99d444b33c0c';

type BackfilledAvailability = 'ALL';

export type AvailabilityBackfillRow = {
  id: string;
  isListed: boolean;
  sourceType: string;
  universalIdentifier: string;
};

// Deletes the access rows the step wrote, from the ids kept in its marker
// row. Run it by hand, then delete the marker row to allow a rerun.
export const REVERT_BACKFILL_AVAILABILITY_SQL = `DELETE FROM "core"."applicationRegistrationAccess" AS a
USING "core"."keyValuePair" AS kv,
  jsonb_array_elements_text(kv."value") AS written("id")
WHERE kv."key" = '${BACKFILL_AVAILABILITY_MARKER_KEY}'
  AND a."applicationRegistrationId" = written."id"::uuid`;

// Only the Finanzas tarball (unlisted) needs an explicit ALL row. Listed
// registrations are ALL by default and every other unlisted one is NONE, both
// without a row, as the access rule reads them.
export const resolveBackfillAvailability = (
  row: AvailabilityBackfillRow,
): BackfilledAvailability | null =>
  row.sourceType === 'tarball' &&
  row.universalIdentifier === FINANZAS_APPLICATION_UNIVERSAL_IDENTIFIER
    ? 'ALL'
    : null;

// A workspace command on purpose: an instance whose cursor is already past
// the 2.51 instance block never runs the instance command that creates the
// schema, so this once-per-instance step creates it too (idempotent) and
// then writes the default access rows. The marker row keeps the id of every
// row it wrote, so the change runs once and can be reverted with
// REVERT_BACKFILL_AVAILABILITY_SQL.
@RegisteredWorkspaceCommand('2.51.0', 1795300000001)
@Command({
  name: 'upgrade:2-51:backfill-application-registration-availability',
  description:
    'Once per instance, create the availability schema and set the default availability of existing registrations',
})
export class BackfillApplicationRegistrationAvailabilityCommand extends ProvisionedWorkspaceCommandRunner {
  constructor(
    protected readonly workspaceIteratorService: WorkspaceIteratorService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {
    super(workspaceIteratorService);
  }

  override async runOnWorkspace({
    workspaceId,
    options,
  }: RunOnWorkspaceArgs): Promise<void> {
    if (options.dryRun) {
      this.logger.log(
        `[DRY RUN] Workspace ${workspaceId}: would create the availability tables and write default access rows once`,
      );

      return;
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        BACKFILL_AVAILABILITY_MARKER_KEY,
      ]);

      await addApplicationRegistrationAvailabilitySchema(manager);

      const markers = await manager.query(
        `SELECT 1 FROM "core"."keyValuePair"
         WHERE "key" = $1
           AND "userId" IS NULL AND "workspaceId" IS NULL AND "applicationId" IS NULL`,
        [BACKFILL_AVAILABILITY_MARKER_KEY],
      );

      if (markers.length > 0) {
        return;
      }

      const rows: AvailabilityBackfillRow[] = await manager.query(
        `SELECT "id", "isListed", "sourceType", "universalIdentifier"
         FROM "core"."applicationRegistration"`,
      );

      const idsToOpen = rows
        .filter((row) => resolveBackfillAvailability(row) === 'ALL')
        .map((row) => row.id);

      const written: { applicationRegistrationId: string }[] =
        idsToOpen.length === 0
          ? []
          : await manager.query(
              `INSERT INTO "core"."applicationRegistrationAccess" ("applicationRegistrationId", "availability")
               SELECT unnest($1::uuid[]), 'ALL'
               ON CONFLICT ("applicationRegistrationId") DO NOTHING
               RETURNING "applicationRegistrationId"`,
              [idsToOpen],
            );

      await manager.query(
        `INSERT INTO "core"."keyValuePair" ("key", "value", "type")
         VALUES ($1, $2::jsonb, 'CONFIG_VARIABLE')`,
        [
          BACKFILL_AVAILABILITY_MARKER_KEY,
          JSON.stringify(written.map((row) => row.applicationRegistrationId)),
        ],
      );

      this.logger.log(
        `Wrote ALL access on ${written.length} of ${rows.length} registration(s)`,
      );
    });
  }
}
