import { InjectDataSource } from '@nestjs/typeorm';

import { Command } from 'nest-commander';
import { DataSource } from 'typeorm';

import { ProvisionedWorkspaceCommandRunner } from 'src/database/commands/command-runners/provisioned-workspace.command-runner';
import { WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { type RunOnWorkspaceArgs } from 'src/database/commands/command-runners/workspace.command-runner';
import { addViewContractSchema } from 'src/database/commands/upgrade-version-command/2-51/utils/add-view-contract-schema.util';
import { RegisteredWorkspaceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-workspace-command.decorator';

// A workspace command on purpose: an instance whose cursor is already past the
// 2.51 instance block never runs the instance command that creates the table.
@RegisteredWorkspaceCommand('2.51.0', 1795400000001)
@Command({
  name: 'upgrade:2-51:add-view-contract-table',
  description: 'Create the view contract table when it does not exist',
})
export class AddViewContractTableCommand extends ProvisionedWorkspaceCommandRunner {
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
        `[DRY RUN] Workspace ${workspaceId}: would create the view contract table`,
      );

      return;
    }

    // CREATE TABLE IF NOT EXISTS alone can still fail when two sessions race
    await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        AddViewContractTableCommand.name,
      ]);
      await addViewContractSchema(manager);
    });
  }
}
