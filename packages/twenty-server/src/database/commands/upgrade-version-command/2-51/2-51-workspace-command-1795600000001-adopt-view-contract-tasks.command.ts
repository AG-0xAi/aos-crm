import { InjectDataSource } from '@nestjs/typeorm';

import { Command } from 'nest-commander';
import { isDefined } from 'twenty-shared/utils';
import { DataSource, In, Like } from 'typeorm';

import { ProvisionedWorkspaceCommandRunner } from 'src/database/commands/command-runners/provisioned-workspace.command-runner';
import { WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { type RunOnWorkspaceArgs } from 'src/database/commands/command-runners/workspace.command-runner';
import { addViewContractTaskColumns } from 'src/database/commands/upgrade-version-command/2-51/utils/add-view-contract-task-columns.util';
import { RegisteredWorkspaceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-workspace-command.decorator';
import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { type FlatView } from 'src/engine/metadata-modules/flat-view/types/flat-view.type';
import { type FlatViewMaps } from 'src/engine/metadata-modules/flat-view/types/flat-view-maps.type';
import { resolveEffectiveFlatEntity } from 'src/engine/metadata-modules/overrides/utils/resolve-effective-flat-entity.util';
import { type ViewContractInput } from 'src/engine/metadata-modules/view/types/view-contract-input.type';
import { ViewContractStatus } from 'src/engine/metadata-modules/view/enums/view-contract-status.enum';
import { type ViewContractRow } from 'src/engine/metadata-modules/view/types/view-contract-row.type';
import { buildUndeclaredViewContractTaskTitle } from 'src/engine/metadata-modules/view/utils/build-undeclared-view-contract-task-title.util';
import { buildViewContractTaskContent } from 'src/engine/metadata-modules/view/utils/build-view-contract-task-content.util';
import { findFinalTaskStatuses } from 'src/engine/metadata-modules/view/utils/find-final-task-statuses.util';
import { findMissingViewContractItems } from 'src/engine/metadata-modules/view/utils/find-missing-view-contract-items.util';
import { isViewContractTaskOpen } from 'src/engine/metadata-modules/view/utils/is-view-contract-task-open.util';
import { lockViewContract } from 'src/engine/metadata-modules/view/utils/lock-view-contract.util';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { buildSystemAuthContext } from 'src/engine/twenty-orm/utils/build-system-auth-context.util';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';

const getSavedTaskReference = (viewId: string): string =>
  `Vista ${viewId}, sin disparador activo para `;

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

    const { flatViewMaps, flatObjectMetadataMaps, flatFieldMetadataMaps } =
      await this.workspaceCacheService.getOrRecompute(workspaceId, [
        'flatViewMaps',
        'flatObjectMetadataMaps',
        'flatFieldMetadataMaps',
      ]);
    const finalTaskStatuses = findFinalTaskStatuses({
      flatObjectMetadataMaps,
      flatFieldMetadataMaps,
    });

    const adoptedCount = await this.workspaceOrmManager.executeInWorkspaceContext(
      () =>
        this.workspaceOrmManager.runInWorkspaceTransaction((transactionScope) =>
          this.adoptTasks({ transactionScope, flatViewMaps, finalTaskStatuses }),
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
    finalTaskStatuses,
  }: {
    transactionScope: WorkspaceTransactionScope;
    flatViewMaps: FlatViewMaps;
    finalTaskStatuses: string[];
  }): Promise<number> {
    const { workspaceId } = transactionScope;
    const contracts = (await transactionScope.executeRawQuery(
      `SELECT "viewId" FROM "core"."viewContract"
       WHERE "workspaceId" = $1 AND "status" = $2 AND "taskId" IS NULL
       ORDER BY "createdAt", "id"`,
      [workspaceId, ViewContractStatus.INCOMPLETE],
    )) as { viewId: string }[];

    if (contracts.length === 0) {
      return 0;
    }

    const taskRepository = transactionScope.getRepository('task', {
      shouldBypassPermissionChecks: true,
    });
    const adoptedTaskIds = new Set<string>();

    for (const { viewId } of contracts) {
      const contract = await lockViewContract(transactionScope, viewId);
      const flatView = findFlatEntityByIdInFlatEntityMaps({
        flatEntityId: viewId,
        flatEntityMaps: flatViewMaps,
      });

      if (
        !isDefined(flatView) ||
        !isDefined(contract) ||
        contract.status !== ViewContractStatus.INCOMPLETE ||
        isDefined(contract.taskId)
      ) {
        continue;
      }

      const view = resolveEffectiveFlatEntity({
        metadataName: 'view',
        flatEntity: flatView,
      });
      const tasks = await taskRepository.find({
        where: [
          {
            bodyV2: {
              markdown: Like(`%${getSavedTaskReference(viewId)}%`),
            },
          },
          // The tasks of the 2.51 backfill have no body, only one of these titles
          ...(isDefined(contract.purpose)
            ? []
            : [
                {
                  title: In(
                    [true, false].map((isArchivingEnabled) =>
                      buildUndeclaredViewContractTaskTitle({
                        viewName: view.name,
                        isArchivingEnabled,
                      }),
                    ),
                  ),
                },
              ]),
        ],
        order: { createdAt: 'DESC' },
      });
      const openTasks = tasks.filter(
        (task) =>
          isViewContractTaskOpen(task, finalTaskStatuses) &&
          !adoptedTaskIds.has(task.id),
      );
      // Two views can share a name, so the title alone can match the task of another owner
      const openTask =
        openTasks.find(
          ({ assigneeId }) => assigneeId === contract.ownerWorkspaceMemberId,
        ) ?? openTasks[0];

      if (!isDefined(openTask)) {
        continue;
      }

      adoptedTaskIds.add(openTask.id);
      await transactionScope.executeRawQuery(
        `UPDATE "core"."viewContract" SET "taskId" = $3, "taskBody" = $4
         WHERE "workspaceId" = $1 AND "viewId" = $2`,
        [
          workspaceId,
          viewId,
          openTask.id,
          this.buildAdoptedTaskBody({
            view,
            contract,
            markdown: openTask.bodyV2?.markdown ?? '',
          }),
        ],
      );
    }

    return adoptedTaskIds.size;
  }

  // What the check would write to say what the task already says. The check only
  // rewrites a task, and loses the notes in it, when it has something else to say.
  private buildAdoptedTaskBody({
    view,
    contract,
    markdown,
  }: {
    view: FlatView;
    contract: ViewContractRow;
    markdown: string;
  }): string {
    // Editing the task in the interface escapes its markdown
    const taskLine = markdown
      .split('\n')
      .map((line) => line.replace(/\\(.)/g, '$1'))
      .find((line) => line.includes(getSavedTaskReference(view.id)));
    const eventNames = new Set(
      (contract.events ?? []).map(({ eventName }) => eventName),
    );

    return buildViewContractTaskContent({
      view,
      contract,
      missingItems: findMissingViewContractItems(
        contract as Partial<ViewContractInput>,
      ),
      missingTriggers: [...eventNames].filter((eventName) =>
        taskLine?.includes(`«${eventName}»`),
      ),
      selectWarnings: [],
      isArchivingEnabled: false,
      archiveWarningDate: null,
      isExpired: false,
    }).body;
  }
}
