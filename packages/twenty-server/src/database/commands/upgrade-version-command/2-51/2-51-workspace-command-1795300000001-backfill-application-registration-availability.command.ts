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

// A workspace command on purpose: an instance whose cursor is already past
// the 2.51 instance block never runs the instance command that creates the
// schema, so this once-per-instance step creates it too (idempotent) and
// then sets the defaults: listed registrations and the Finanzas tarball get
// ALL, everything else keeps the column default NONE. The marker row keeps
// the ids set to ALL, so the change runs once and can be reverted with:
// UPDATE "core"."applicationRegistration" SET "availability" = 'NONE'
// WHERE id IN (SELECT jsonb_array_elements_text(value)::uuid
// FROM "core"."keyValuePair" WHERE key = '<marker key>')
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

      const [updatedRows] = await manager.query(
        `UPDATE "core"."applicationRegistration"
         SET "availability" = 'ALL'
         WHERE "isListed" = true
            OR ("sourceType" = 'tarball' AND "universalIdentifier" = $1)
         RETURNING "id"`,
        [FINANZAS_APPLICATION_UNIVERSAL_IDENTIFIER],
      );

      const updatedIds = (updatedRows as { id: string }[]).map((row) => row.id);

      await manager.query(
        `INSERT INTO "core"."keyValuePair" ("key", "value", "type")
         VALUES ($1, $2::jsonb, 'CONFIG_VARIABLE')`,
        [BACKFILL_AVAILABILITY_MARKER_KEY, JSON.stringify(updatedIds)],
      );

      this.logger.log(
        `Set availability ALL on ${updatedIds.length} registration(s): ${updatedIds.join(', ')}`,
      );
    });
  }
}
