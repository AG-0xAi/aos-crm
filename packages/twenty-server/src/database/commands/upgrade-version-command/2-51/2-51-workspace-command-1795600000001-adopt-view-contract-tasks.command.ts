import { InjectDataSource } from '@nestjs/typeorm';

import { Command } from 'nest-commander';
import { isDefined } from 'twenty-shared/utils';
import { DataSource, Like } from 'typeorm';

import { ProvisionedWorkspaceCommandRunner } from 'src/database/commands/command-runners/provisioned-workspace.command-runner';
import { WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { type RunOnWorkspaceArgs } from 'src/database/commands/command-runners/workspace.command-runner';
import { addViewContractTaskColumns } from 'src/database/commands/upgrade-version-command/2-51/utils/add-view-contract-task-columns.util';
import { RegisteredWorkspaceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-workspace-command.decorator';
import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { type FlatViewMaps } from 'src/engine/metadata-modules/flat-view/types/flat-view-maps.type';
import { resolveEffectiveFlatEntity } from 'src/engine/metadata-modules/overrides/utils/resolve-effective-flat-entity.util';
import { ViewContractStatus } from 'src/engine/metadata-modules/view/enums/view-contract-status.enum';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { buildSystemAuthContext } from 'src/engine/twenty-orm/utils/build-system-auth-context.util';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';

// Creates the columns too: an instance whose cursor is already past the 2.51
// instance block never runs the instance command that adds them.
@RegisteredWorkspaceCommand('2.51.0', 1795600000001)
@Command({
  name: 'upgrade:2-51:adopt-view-contract-tasks',
  description:
    'Add the task columns to the view contracts and link each INCOMPLETE contract to the open task it already has',
})
export class AdoptViewContractTasksCommand extends ProvisionedWorkspaceCommandRunner {
  constructor(
    protected readonly workspaceIteratorService: WorkspaceIteratorService,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly workspaceCacheService: WorkspaceCacheService,
    private readonly workspaceOrmManager: WorkspaceOrmManager,
  ) {
    super(workspaceIteratorService);
  }

  override async runOnWorkspace({
    workspaceId,
    options,
  }: RunOnWorkspaceArgs): Promise<void> {
    if (options.dryRun) {
      this.logger.log(
        `[DRY RUN] Workspace ${workspaceId}: would add the task columns and link the open tasks of its INCOMPLETE contracts`,
      );

      return;
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        AdoptViewContractTasksCommand.name,
      ]);
      await addViewContractTaskColumns(manager);
      // The last save is the latest moment a contract can have become INCOMPLETE
      await manager.query(
        `UPDATE "core"."viewContract"
         SET "statusChangedAt" = COALESCE("lastReviewedAt", "createdAt")
         WHERE "workspaceId" = $1 AND "statusChangedAt" IS NULL`,
        [workspaceId],
      );
    });

    const { flatViewMaps } = await this.workspaceCacheService.getOrRecompute(
      workspaceId,
      ['flatViewMaps'],
    );

    const adoptedCount = await this.workspaceOrmManager.executeInWorkspaceContext(
      () =>
        this.workspaceOrmManager.runInWorkspaceTransaction((transactionScope) =>
          this.adoptTasks({ transactionScope, flatViewMaps }),
        ),
      buildSystemAuthContext(workspaceId),
    );

    this.logger.log(
      `Workspace ${workspaceId}: linked ${adoptedCount} contract(s) to their open task`,
    );
  }

  private async adoptTasks({
    transactionScope,
    flatViewMaps,
  }: {
    transactionScope: WorkspaceTransactionScope;
    flatViewMaps: FlatViewMaps;
  }): Promise<number> {
    const { workspaceId } = transactionScope;
    const contracts = (await transactionScope.executeRawQuery(
      `SELECT "viewId", "purpose" FROM "core"."viewContract"
       WHERE "workspaceId" = $1 AND "status" = $2 AND "taskId" IS NULL
       ORDER BY "createdAt", "id"
       FOR UPDATE`,
      [workspaceId, ViewContractStatus.INCOMPLETE],
    )) as { viewId: string; purpose: string | null }[];

    if (contracts.length === 0) {
      return 0;
    }

    const taskRepository = transactionScope.getRepository('task', {
      shouldBypassPermissionChecks: true,
    });
    const adoptedTaskIds = new Set<string>();

    for (const { viewId, purpose } of contracts) {
      const flatView = findFlatEntityByIdInFlatEntityMaps({
        flatEntityId: viewId,
        flatEntityMaps: flatViewMaps,
      });

      if (!isDefined(flatView)) {
        continue;
      }

      const { name } = resolveEffectiveFlatEntity({
        metadataName: 'view',
        flatEntity: flatView,
      });
      const tasks = await taskRepository.find({
        where: [
          {
            bodyV2: {
              markdown: Like(`%Vista ${viewId}, sin disparador activo para %`),
            },
          },
          // The tasks of the 2.51 backfill have no body, only this title
          ...(isDefined(purpose)
            ? []
            : [
                {
                  title: `Esta vista no tiene contrato: decláralo o se archivará («${name}»)`,
                },
              ]),
        ],
        order: { createdAt: 'DESC' },
      });
      const openTask = tasks.find(
        ({ id, status }) => status !== 'DONE' && !adoptedTaskIds.has(id),
      );

      if (!isDefined(openTask)) {
        continue;
      }

      adoptedTaskIds.add(openTask.id);
      await transactionScope.executeRawQuery(
        `UPDATE "core"."viewContract" SET "taskId" = $3
         WHERE "workspaceId" = $1 AND "viewId" = $2`,
        [workspaceId, viewId, openTask.id],
      );
    }

    return adoptedTaskIds.size;
  }
}
