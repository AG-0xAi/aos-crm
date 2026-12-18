import { InjectDataSource } from '@nestjs/typeorm';

import { Command } from 'nest-commander';
import { DataSource } from 'typeorm';

import { ProvisionedWorkspaceCommandRunner } from 'src/database/commands/command-runners/provisioned-workspace.command-runner';
import { WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { type RunOnWorkspaceArgs } from 'src/database/commands/command-runners/workspace.command-runner';
import { RegisteredWorkspaceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-workspace-command.decorator';

export const UNLIST_REGISTRY_SYNCED_MARKER_KEY =
  'betty.unlist-registry-synced-registrations';

// This is a workspace command on purpose: instances already past the last
// 2.51 workspace command never run a new instance command of 2.51. The
// instance-wide change is guarded by a marker row that also keeps the ids
// of the unlisted registrations, so it runs once and can be reverted with:
// UPDATE "core"."applicationRegistration" SET "isListed" = true
// WHERE id IN (SELECT jsonb_array_elements_text(value) ::uuid
// FROM "core"."keyValuePair" WHERE key = '<marker key>')
@RegisteredWorkspaceCommand('2.51.0', 1795200000000)
@Command({
  name: 'upgrade:2-51:unlist-registry-synced-registrations',
  description:
    'Once per instance, unlist the ownerless NPM registrations synced from the public registry',
})
export class UnlistRegistrySyncedRegistrationsCommand extends ProvisionedWorkspaceCommandRunner {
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
        `[DRY RUN] Workspace ${workspaceId}: would unlist ownerless NPM registrations once`,
      );

      return;
    }

    await this.dataSource.transaction(async (manager) => {
      const markers = await manager.query(
        `SELECT 1 FROM "core"."keyValuePair"
         WHERE "key" = $1
           AND "userId" IS NULL AND "workspaceId" IS NULL AND "applicationId" IS NULL`,
        [UNLIST_REGISTRY_SYNCED_MARKER_KEY],
      );

      if (markers.length > 0) {
        return;
      }

      const [unlistedRows] = await manager.query(
        `UPDATE "core"."applicationRegistration"
         SET "isListed" = false
         WHERE "sourceType" = 'npm'
           AND "isListed" = true
           AND "ownerWorkspaceId" IS NULL
         RETURNING "id"`,
      );

      const unlistedIds = (unlistedRows as { id: string }[]).map(
        (row) => row.id,
      );

      await manager.query(
        `INSERT INTO "core"."keyValuePair" ("key", "value", "type")
         VALUES ($1, $2::jsonb, 'CONFIG_VARIABLE')`,
        [UNLIST_REGISTRY_SYNCED_MARKER_KEY, JSON.stringify(unlistedIds)],
      );

      this.logger.log(
        `Unlisted ${unlistedIds.length} NPM registration(s): ${unlistedIds.join(', ')}`,
      );
    });
  }
}
