import { randomUUID } from 'node:crypto';

import { Command } from 'nest-commander';
import { isDefined } from 'twenty-shared/utils';

import { ProvisionedWorkspaceCommandRunner } from 'src/database/commands/command-runners/provisioned-workspace.command-runner';
import { WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { type RunOnWorkspaceArgs } from 'src/database/commands/command-runners/workspace.command-runner';
import { BACKFILL_VIEW_CONTRACTS_MARKER_KEY } from 'src/database/commands/upgrade-version-command/2-51/constants/backfill-view-contracts-marker-key.constant';
import { findHandMadeTeamFlatViews } from 'src/database/commands/upgrade-version-command/2-51/utils/find-hand-made-team-flat-views.util';
import { ApplicationService } from 'src/engine/core-modules/application/application.service';
import { RegisteredWorkspaceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-workspace-command.decorator';
import { TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';
import { type FlatView } from 'src/engine/metadata-modules/flat-view/types/flat-view.type';
import { ViewContractStatus } from 'src/engine/metadata-modules/view/enums/view-contract-status.enum';
import { buildUndeclaredViewContractTaskTitle } from 'src/engine/metadata-modules/view/utils/build-undeclared-view-contract-task-title.util';
import { createViewContractTask } from 'src/engine/metadata-modules/view/utils/create-view-contract-task.util';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { buildSystemAuthContext } from 'src/engine/twenty-orm/utils/build-system-auth-context.util';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { STANDARD_ROLE } from 'src/engine/workspace-manager/twenty-standard-application/constants/standard-role.constant';

@RegisteredWorkspaceCommand('2.51.0', 1795400000002)
@Command({
  name: 'upgrade:2-51:backfill-view-contracts',
  description:
    'Once per workspace, give every hand-made team view without a contract an INCOMPLETE one and a task for its owner',
})
export class BackfillViewContractsCommand extends ProvisionedWorkspaceCommandRunner {
  constructor(
    protected readonly workspaceIteratorService: WorkspaceIteratorService,
    private readonly applicationService: ApplicationService,
    private readonly workspaceCacheService: WorkspaceCacheService,
    private readonly workspaceOrmManager: WorkspaceOrmManager,
    private readonly twentyConfigService: TwentyConfigService,
  ) {
    super(workspaceIteratorService);
  }

  override async runOnWorkspace({
    workspaceId,
    options,
  }: RunOnWorkspaceArgs): Promise<void> {
    const { workspaceCustomFlatApplication } =
      await this.applicationService.findWorkspaceTwentyStandardAndCustomApplicationOrThrow(
        { workspaceId },
      );
    const { flatViewMaps, flatPageLayoutWidgetMaps, flatObjectMetadataMaps } =
      await this.workspaceCacheService.getOrRecompute(workspaceId, [
        'flatViewMaps',
        'flatPageLayoutWidgetMaps',
        'flatObjectMetadataMaps',
      ]);
    const handMadeViews = findHandMadeTeamFlatViews({
      flatViewMaps,
      flatPageLayoutWidgetMaps,
      flatObjectMetadataMaps,
      workspaceCustomApplicationId: workspaceCustomFlatApplication.id,
    });

    if (handMadeViews.length === 0) {
      this.logger.log(
        `Workspace ${workspaceId}: no hand-made team view without a contract, skipping`,
      );

      return;
    }

    const existingObjectNames = new Set(
      Object.values(flatObjectMetadataMaps.byUniversalIdentifier)
        .filter(isDefined)
        .map(({ nameSingular }) => nameSingular),
    );
    const missingObjectNames = ['workspaceMember', 'task'].filter(
      (nameSingular) => !existingObjectNames.has(nameSingular),
    );

    // Old or partly provisioned workspaces can lack these objects; leave them alone
    if (missingObjectNames.length > 0) {
      this.logger.warn(
        `Workspace ${workspaceId}: missing ${missingObjectNames.join(', ')}, skipping ${handMadeViews.length} hand-made team view(s)`,
      );

      return;
    }

    if (options.dryRun) {
      this.logger.log(
        `[DRY RUN] Workspace ${workspaceId}: would review ${handMadeViews.length} hand-made team view(s) once`,
      );

      return;
    }

    await this.workspaceOrmManager.executeInWorkspaceContext(
      () =>
        this.workspaceOrmManager.runInWorkspaceTransaction((transactionScope) =>
          this.backfill({ transactionScope, handMadeViews }),
        ),
      buildSystemAuthContext(workspaceId),
    );
  }

  private async backfill({
    transactionScope,
    handMadeViews,
  }: {
    transactionScope: WorkspaceTransactionScope;
    handMadeViews: FlatView[];
  }): Promise<void> {
    const { workspaceId } = transactionScope;

    // A concurrent run waits here on the unique index and then finds the marker
    const insertedMarkers = await transactionScope.executeRawQuery(
      `INSERT INTO "core"."keyValuePair" ("key", "workspaceId", "value", "type")
       VALUES ($1, $2, '[]'::jsonb, 'CONFIG_VARIABLE')
       ON CONFLICT DO NOTHING
       RETURNING "id"`,
      [BACKFILL_VIEW_CONTRACTS_MARKER_KEY, workspaceId],
    );

    if (insertedMarkers.length === 0) {
      return;
    }

    const findOwnerId = await this.buildOwnerFinder(transactionScope);
    const isArchivingEnabled =
      this.twentyConfigService.get('VIEW_CONTRACT_ARCHIVE_AFTER_DAYS') > 0;
    const createdTaskIds: string[] = [];

    for (const view of handMadeViews) {
      const ownerWorkspaceMemberId = findOwnerId(view.createdByUserWorkspaceId);

      const insertedContracts = await transactionScope.executeRawQuery(
        `INSERT INTO "core"."viewContract" ("workspaceId", "viewId", "ownerWorkspaceMemberId", "status")
         VALUES ($1, $2, $3, $4)
         ON CONFLICT ("workspaceId", "viewId") DO NOTHING
         RETURNING "id"`,
        [
          workspaceId,
          view.id,
          ownerWorkspaceMemberId,
          ViewContractStatus.INCOMPLETE,
        ],
      );

      if (insertedContracts.length === 0) {
        continue;
      }

      const taskId = randomUUID();

      await createViewContractTask({
        transactionScope,
        id: taskId,
        title: buildUndeclaredViewContractTaskTitle({
          viewName: view.name,
          isArchivingEnabled,
        }),
        ownerWorkspaceMemberId,
        // An upgrade must not start the workspace's own task automations
        shouldSkipEventEmission: true,
      });
      createdTaskIds.push(taskId);
    }

    // down() sends exactly these tasks to the trash
    await transactionScope.executeRawQuery(
      `UPDATE "core"."keyValuePair" SET "value" = $1::jsonb WHERE "id" = $2`,
      [JSON.stringify(createdTaskIds), insertedMarkers[0].id],
    );

    this.logger.log(
      `Workspace ${workspaceId}: wrote ${createdTaskIds.length} INCOMPLETE contract(s)`,
    );
  }

  private async buildOwnerFinder(
    transactionScope: WorkspaceTransactionScope,
  ): Promise<(userWorkspaceId: string | null) => string | null> {
    const members = await transactionScope
      .getRepository('workspaceMember', { shouldBypassPermissionChecks: true })
      .find({ select: { id: true, userId: true } });
    const memberIdByUserId = new Map(
      members.map(({ id, userId }) => [userId as string, id]),
    );

    const userWorkspaces = (await transactionScope.executeRawQuery(
      `SELECT uw."id", uw."userId", COALESCE(r."universalIdentifier" = $2, false) AS "isAdmin"
       FROM "core"."userWorkspace" uw
       LEFT JOIN "core"."roleTarget" rt
         ON rt."userWorkspaceId" = uw."id" AND rt."workspaceId" = uw."workspaceId"
       LEFT JOIN "core"."role" r ON r."id" = rt."roleId"
       WHERE uw."workspaceId" = $1 AND uw."deletedAt" IS NULL
       ORDER BY uw."createdAt", uw."id"`,
      [transactionScope.workspaceId, STANDARD_ROLE.admin.universalIdentifier],
    )) as { id: string; userId: string; isAdmin: boolean }[];

    const currentMembers = userWorkspaces.filter(({ userId }) =>
      memberIdByUserId.has(userId),
    );
    const firstAdmin = currentMembers.find(({ isAdmin }) => isAdmin);

    return (userWorkspaceId) => {
      const owner =
        currentMembers.find(({ id }) => id === userWorkspaceId) ?? firstAdmin;

      return isDefined(owner)
        ? (memberIdByUserId.get(owner.userId) ?? null)
        : null;
    };
  }
}
