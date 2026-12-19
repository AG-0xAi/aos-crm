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

type AvailabilityValue = 'ALL' | 'GRANTED' | 'NONE';

export type AvailabilityBackfillRow = {
  id: string;
  availability: AvailabilityValue;
  isListed: boolean;
  sourceType: string;
  universalIdentifier: string;
};

export type AvailabilityBackfillMarkerEntry = {
  id: string;
  availability: AvailabilityValue;
};

// Restores what the step overwrote, from the ids and previous values kept in
// its marker row. Run it by hand, then delete the marker row to allow a rerun.
export const REVERT_BACKFILL_AVAILABILITY_SQL = `UPDATE "core"."applicationRegistration" AS r
SET "availability" = p."availability"
FROM "core"."keyValuePair" AS kv,
  jsonb_to_recordset(kv."value") AS p("id" uuid, "availability" text)
WHERE kv."key" = '${BACKFILL_AVAILABILITY_MARKER_KEY}'
  AND r."id" = p."id"`;

// Listed registrations and the Finanzas tarball are ALL; every other one,
// the NPM ones the registry sync left unlisted included, is NONE.
export const resolveBackfillAvailability = (
  row: AvailabilityBackfillRow,
): AvailabilityValue =>
  row.isListed ||
  (row.sourceType === 'tarball' &&
    row.universalIdentifier === FINANZAS_APPLICATION_UNIVERSAL_IDENTIFIER)
    ? 'ALL'
    : 'NONE';

// A workspace command on purpose: an instance whose cursor is already past
// the 2.51 instance block never runs the instance command that creates the
// schema, so this once-per-instance step creates it too (idempotent) and
// then sets the defaults. The marker row keeps the id and previous value of
// every row it changed, so the change runs once and can be reverted with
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
        `[DRY RUN] Workspace ${workspaceId}: would create the availability schema and set default availability once`,
      );

      return;
    }

    await this.dataSource.transaction(async (manager) => {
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
        `SELECT "id", "availability", "isListed", "sourceType", "universalIdentifier"
         FROM "core"."applicationRegistration"`,
      );

      const changed = rows
        .map((row) => ({ row, target: resolveBackfillAvailability(row) }))
        .filter(({ row, target }) => row.availability !== target);

      for (const target of ['ALL', 'NONE'] as const) {
        const ids = changed
          .filter((entry) => entry.target === target)
          .map(({ row }) => row.id);

        if (ids.length > 0) {
          await manager.query(
            `UPDATE "core"."applicationRegistration"
             SET "availability" = $1
             WHERE "id" = ANY($2::uuid[])`,
            [target, ids],
          );
        }
      }

      const previous: AvailabilityBackfillMarkerEntry[] = changed.map(
        ({ row }) => ({ id: row.id, availability: row.availability }),
      );

      await manager.query(
        `INSERT INTO "core"."keyValuePair" ("key", "value", "type")
         VALUES ($1, $2::jsonb, 'CONFIG_VARIABLE')`,
        [BACKFILL_AVAILABILITY_MARKER_KEY, JSON.stringify(previous)],
      );

      this.logger.log(
        `Backfilled availability on ${changed.length} of ${rows.length} registration(s)`,
      );
    });
  }
}
