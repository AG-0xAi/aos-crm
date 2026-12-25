import { Injectable, Logger } from '@nestjs/common';

import { ViewVisibility } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { type FlatView } from 'src/engine/metadata-modules/flat-view/types/flat-view.type';
import { resolveEffectiveFlatEntity } from 'src/engine/metadata-modules/overrides/utils/resolve-effective-flat-entity.util';
import { ViewContractStatus } from 'src/engine/metadata-modules/view/enums/view-contract-status.enum';
import { ViewContractService } from 'src/engine/metadata-modules/view/services/view-contract.service';
import { ViewService } from 'src/engine/metadata-modules/view/services/view.service';
import { type CompleteViewContract } from 'src/engine/metadata-modules/view/types/complete-view-contract.type';
import { type ViewContractRow } from 'src/engine/metadata-modules/view/types/view-contract-row.type';
import {
  buildSelectOptionsWarning,
  type SelectFieldSnapshot,
} from 'src/engine/metadata-modules/view/utils/build-select-options-warning.util';
import {
  addDaysToUtcDate,
  isViewContractExpired,
} from 'src/engine/metadata-modules/view/utils/get-view-contract-archive-date.util';
import { lockViewContract } from 'src/engine/metadata-modules/view/utils/lock-view-contract.util';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { buildSystemAuthContext } from 'src/engine/twenty-orm/utils/build-system-auth-context.util';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';

const DAY_IN_MS = 24 * 60 * 60 * 1000;

const CLOSING_REASON_BY_PREVIOUS_STATUS: Record<ViewContractStatus, string> = {
  [ViewContractStatus.INCOMPLETE]:
    'el responsable del contrato existe y todos sus eventos tienen un disparador activo',
  [ViewContractStatus.STALE]: 'los datos de la vista han vuelto a cambiar',
  [ViewContractStatus.VALID]: 'el contrato es válido',
  [ViewContractStatus.ARCHIVED]: 'el contrato es válido',
};

type MissingResponsibleFinder = Awaited<
  ReturnType<ViewContractService['loadMissingResponsibleFinder']>
>;

type NextState = {
  contract: ViewContractRow;
  missingTriggers: string[];
  missingResponsible?: string;
  isExpired: boolean;
};

@Injectable()
export class ViewContractFreshnessService {
  private readonly logger = new Logger(ViewContractFreshnessService.name);

  constructor(
    private readonly viewContractService: ViewContractService,
    private readonly viewService: ViewService,
    private readonly workspaceCacheService: WorkspaceCacheService,
    private readonly workspaceOrmManager: WorkspaceOrmManager,
  ) {}

  async checkWorkspace({
    workspaceId,
    now,
  }: {
    workspaceId: string;
    now: Date;
  }): Promise<void> {
    await this.workspaceOrmManager.executeInWorkspaceContext(async () => {
      const views = (await this.findViewsWithContract(workspaceId)).filter(
        ({ visibility }) => visibility === ViewVisibility.WORKSPACE,
      );

      if (views.length === 0) {
        return;
      }

      const findMissingTriggers =
        await this.viewContractService.loadMissingTriggersFinder(workspaceId);
      const findMissingResponsible =
        await this.viewContractService.loadMissingResponsibleFinder(
          workspaceId,
        );
      const lastDataChangeByObjectId = new Map<string, Date | null>();
      const errors: unknown[] = [];

      for (const view of views) {
        try {
          if (!lastDataChangeByObjectId.has(view.objectMetadataId)) {
            lastDataChangeByObjectId.set(
              view.objectMetadataId,
              await this.findLastDataChange({ view, workspaceId }),
            );
          }

          await this.checkView({
            view,
            lastDataChangeAt:
              lastDataChangeByObjectId.get(view.objectMetadataId) ?? null,
            findMissingTriggers,
            findMissingResponsible,
            now,
          });
        } catch (error) {
          errors.push(error);
        }
      }

      // One broken contract does not hold back the others of its workspace
      if (errors.length > 0) {
        throw errors[0];
      }
    }, buildSystemAuthContext(workspaceId));
  }

  // Never throws: a field change must not fail because its warning did.
  // filterViewIds are the views that filtered by the field before the change,
  // because removing an option can delete their filter.
  async warnSelectOptionsChanged({
    workspaceId,
    before,
    after,
    filterViewIds = [],
  }: {
    workspaceId: string;
    before: SelectFieldSnapshot;
    after: SelectFieldSnapshot;
    filterViewIds?: string[];
  }): Promise<void> {
    try {
      const newSelectWarning = buildSelectOptionsWarning({ before, after });

      if (!isDefined(newSelectWarning)) {
        return;
      }

      await this.workspaceOrmManager.executeInWorkspaceContext(async () => {
        const isUsedByView = await this.buildFieldUsageFinder({
          workspaceId,
          field: before,
          filterViewIds,
        });
        const findMissingTriggers =
          await this.viewContractService.loadMissingTriggersFinder(workspaceId);
        const findMissingResponsible =
          await this.viewContractService.loadMissingResponsibleFinder(
            workspaceId,
          );

        const teamViews = (
          await this.findViewsWithContract(workspaceId)
        ).filter(({ visibility }) => visibility === ViewVisibility.WORKSPACE);

        for (const view of teamViews) {
          try {
            await this.warnView({
              view,
              isUsedByView,
              findMissingTriggers,
              findMissingResponsible,
              newSelectWarning,
            });
          } catch (error) {
            this.logWarningFailure(workspaceId, error);
          }
        }
      }, buildSystemAuthContext(workspaceId));
    } catch (error) {
      this.logWarningFailure(workspaceId, error);
    }
  }

  private logWarningFailure(workspaceId: string, error: unknown): void {
    this.logger.error(
      `Could not warn about changed select options in workspace ${workspaceId} (${error instanceof Error ? error.name : 'unknown error'})`,
    );
  }

  private async warnView({
    view,
    isUsedByView,
    findMissingTriggers,
    findMissingResponsible,
    newSelectWarning,
  }: {
    view: FlatView;
    isUsedByView: (view: FlatView, contract: ViewContractRow) => boolean;
    findMissingTriggers: (events: CompleteViewContract['events']) => string[];
    findMissingResponsible: MissingResponsibleFinder;
    newSelectWarning: string;
  }): Promise<void> {
    await this.workspaceOrmManager.runInWorkspaceTransaction(
      async (transactionScope) => {
        const contract = await lockViewContract(transactionScope, view.id);

        if (
          !isDefined(contract) ||
          contract.status === ViewContractStatus.ARCHIVED ||
          !isUsedByView(view, contract)
        ) {
          return;
        }

        await this.viewContractService.syncTask({
          transactionScope,
          view,
          contract,
          missingTriggers: findMissingTriggers(contract.events),
          missingResponsible: findMissingResponsible(contract.responsible),
          isTransition: false,
          newSelectWarning,
          closingReason: CLOSING_REASON_BY_PREVIOUS_STATUS[contract.status],
          now: new Date(),
        });
      },
    );
  }

  private async checkView({
    view,
    lastDataChangeAt,
    findMissingTriggers,
    findMissingResponsible,
    now,
  }: {
    view: FlatView;
    lastDataChangeAt: Date | null;
    findMissingTriggers: (events: CompleteViewContract['events']) => string[];
    findMissingResponsible: MissingResponsibleFinder;
    now: Date;
  }): Promise<void> {
    await this.workspaceOrmManager.runInWorkspaceTransaction(
      async (transactionScope) => {
        const contract = await lockViewContract(transactionScope, view.id);

        if (
          !isDefined(contract) ||
          contract.status === ViewContractStatus.ARCHIVED
        ) {
          return;
        }

        const next = this.computeNextState({
          contract,
          lastDataChangeAt,
          missingTriggers: findMissingTriggers(contract.events),
          missingResponsible: findMissingResponsible(contract.responsible),
          now,
        });
        const isTransition = next.contract.status !== contract.status;

        if (
          isTransition ||
          contract.lastDataChangeAt?.getTime() !== lastDataChangeAt?.getTime()
        ) {
          await transactionScope.executeRawQuery(
            `UPDATE "core"."viewContract"
             SET "status" = $3, "statusChangedAt" = $4, "lastDataChangeAt" = $5, "updatedAt" = now()
             WHERE "workspaceId" = $1 AND "viewId" = $2`,
            [
              transactionScope.workspaceId,
              view.id,
              next.contract.status,
              next.contract.statusChangedAt,
              lastDataChangeAt,
            ],
          );
        }

        await this.viewContractService.syncTask({
          ...next,
          transactionScope,
          view,
          isTransition,
          newSelectWarning: this.viewContractService.findNewExpiryWarning(
            next.contract,
            now,
          ),
          shouldDropSelectWarnings:
            isTransition && next.contract.status === ViewContractStatus.VALID,
          closingReason: CLOSING_REASON_BY_PREVIOUS_STATUS[contract.status],
          now,
        });

        // Last: if anything before fails, the view stays shared and the next run tries again
        if (next.contract.status === ViewContractStatus.ARCHIVED) {
          await this.unlistView({ transactionScope, view, contract });
        }
      },
    );
  }

  private computeNextState({
    contract,
    lastDataChangeAt,
    missingTriggers,
    missingResponsible,
    now,
  }: {
    contract: ViewContractRow;
    lastDataChangeAt: Date | null;
    missingTriggers: string[];
    missingResponsible?: string;
    now: Date;
  }): NextState {
    const today = addDaysToUtcDate(now, 0);
    const isExpired = isViewContractExpired(contract.expiresOn, now);
    const isIncomplete =
      missingTriggers.length > 0 ||
      isDefined(missingResponsible) ||
      this.viewContractService.findMissingItems(contract).length > 0;
    const archiveDate = isIncomplete
      ? this.viewContractService.getArchiveDate(contract)
      : null;
    const isStale =
      isDefined(lastDataChangeAt) &&
      now.getTime() - lastDataChangeAt.getTime() >
        contract.expectedFreshnessDays * DAY_IN_MS;

    const status =
      isExpired || (isDefined(archiveDate) && archiveDate <= today)
        ? ViewContractStatus.ARCHIVED
        : isIncomplete
          ? ViewContractStatus.INCOMPLETE
          : isStale
            ? ViewContractStatus.STALE
            : ViewContractStatus.VALID;

    return {
      contract: {
        ...contract,
        status,
        statusChangedAt:
          status === contract.status ? contract.statusChangedAt : now,
        lastDataChangeAt,
      },
      missingTriggers,
      missingResponsible,
      isExpired,
    };
  }

  // Only its creator sees an unlisted view, so it goes to the owner of the
  // contract, who gets the task that explains how to restore it.
  private async unlistView({
    transactionScope,
    view,
    contract,
  }: {
    transactionScope: WorkspaceTransactionScope;
    view: FlatView;
    contract: ViewContractRow;
  }): Promise<void> {
    if (view.visibility !== ViewVisibility.WORKSPACE) {
      return;
    }

    const { workspaceId } = transactionScope;
    const { flatWorkspaceMemberMaps } =
      await this.workspaceCacheService.getOrRecompute(workspaceId, [
        'flatWorkspaceMemberMaps',
      ]);
    const owner = isDefined(contract.ownerWorkspaceMemberId)
      ? flatWorkspaceMemberMaps.byId[contract.ownerWorkspaceMemberId]
      : undefined;
    const [ownerUserWorkspace] = isDefined(owner)
      ? await transactionScope.executeRawQuery(
          `SELECT "id" FROM "core"."userWorkspace"
           WHERE "workspaceId" = $1 AND "userId" = $2 AND "deletedAt" IS NULL`,
          [workspaceId, owner.userId],
        )
      : [];

    await this.viewService.updateOne({
      updateViewInput: { id: view.id, visibility: ViewVisibility.UNLISTED },
      workspaceId,
      userWorkspaceId: ownerUserWorkspace?.id as string | undefined,
    });
  }

  private async findViewsWithContract(
    workspaceId: string,
  ): Promise<FlatView[]> {
    const contracts = await this.workspaceOrmManager.runInWorkspaceTransaction(
      (transactionScope) =>
        transactionScope.executeRawQuery(
          `SELECT "viewId" FROM "core"."viewContract"
             WHERE "workspaceId" = $1 AND "status" <> $2
             ORDER BY "createdAt", "id"`,
          [workspaceId, ViewContractStatus.ARCHIVED],
        ),
    );
    const { flatViewMaps } = await this.workspaceCacheService.getOrRecompute(
      workspaceId,
      ['flatViewMaps'],
    );

    return contracts
      .map(({ viewId }) =>
        findFlatEntityByIdInFlatEntityMaps({
          flatEntityId: viewId as string,
          flatEntityMaps: flatViewMaps,
        }),
      )
      .filter(isDefined)
      .map((flatEntity) =>
        resolveEffectiveFlatEntity({ metadataName: 'view', flatEntity }),
      )
      .filter((view) => view.isActive && !isDefined(view.deletedAt));
  }

  // The whole object, not the filters of the view
  private async findLastDataChange({
    view,
    workspaceId,
  }: {
    view: FlatView;
    workspaceId: string;
  }): Promise<Date | null> {
    const { flatObjectMetadataMaps } =
      await this.workspaceCacheService.getOrRecompute(workspaceId, [
        'flatObjectMetadataMaps',
      ]);
    const objectMetadata = findFlatEntityByIdInFlatEntityMaps({
      flatEntityId: view.objectMetadataId,
      flatEntityMaps: flatObjectMetadataMaps,
    });

    if (!isDefined(objectMetadata)) {
      return null;
    }

    const { nameSingular } = objectMetadata;
    const alias = escapeIdentifier(nameSingular);
    const queryBuilder = this.workspaceOrmManager
      .getRepository(nameSingular, { shouldBypassPermissionChecks: true })
      .createQueryBuilder()
      .withDeleted();

    queryBuilder.select([]);
    queryBuilder.addSelect(
      `GREATEST(MAX(${alias}."updatedAt"), MAX(${alias}."createdAt"), MAX(${alias}."deletedAt"))`,
      'value',
    );

    // The tasks this check writes are not data changes of a view of tasks
    if (nameSingular === 'task') {
      queryBuilder.where(
        `${alias}."createdBySource" IS DISTINCT FROM 'SYSTEM'`,
      );
    }

    const row = await queryBuilder.getRawOne<{ value: string | Date | null }>();

    return isDefined(row?.value) ? new Date(row.value) : null;
  }

  private async buildFieldUsageFinder({
    workspaceId,
    field,
    filterViewIds,
  }: {
    workspaceId: string;
    field: SelectFieldSnapshot;
    filterViewIds: string[];
  }): Promise<(view: FlatView, contract: ViewContractRow) => boolean> {
    const { flatViewFilterMaps } =
      await this.workspaceCacheService.getOrRecompute(workspaceId, [
        'flatViewFilterMaps',
      ]);
    const viewIdsFilteringByField = new Set([
      ...filterViewIds,
      ...Object.values(flatViewFilterMaps.byUniversalIdentifier)
        .filter(isDefined)
        .filter(
          ({ fieldMetadataId, deletedAt }) =>
            fieldMetadataId === field.id && !isDefined(deletedAt),
        )
        .map(({ viewId }) => viewId),
    ]);

    return (view, { fieldSources, events }) =>
      viewIdsFilteringByField.has(view.id) ||
      view.mainGroupByFieldMetadataId === field.id ||
      view.kanbanAggregateOperationFieldMetadataId === field.id ||
      (view.objectMetadataId === field.objectMetadataId &&
        [
          ...fieldSources.map(({ fieldName }) => fieldName),
          ...events.flatMap(({ fieldNames }) => fieldNames),
        ].includes(field.name));
  }
}
