import { createHash } from 'crypto';

import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { type MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { ViewType, ViewVisibility } from 'twenty-shared/types';
import { isDefined, isValidUuid, isWidgetViewType } from 'twenty-shared/utils';
import { DataSource } from 'typeorm';

import { TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';
import { WorkflowEntity } from 'src/engine/core-modules/workflow/entities/workflow.entity';
import { buildCoreWorkflowVisibilityWhere } from 'src/engine/core-modules/workflow/utils/build-core-workflow-visibility-where.util';
import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { type FlatView } from 'src/engine/metadata-modules/flat-view/types/flat-view.type';
import { resolveEffectiveFlatEntity } from 'src/engine/metadata-modules/overrides/utils/resolve-effective-flat-entity.util';
import { VIEW_CONTRACT_ARCHIVE_WARNING_DAYS } from 'src/engine/metadata-modules/view/constants/view-contract-archive-warning-days.constant';
import { type ViewContractBannerDTO } from 'src/engine/metadata-modules/view/dtos/view-contract-banner.dto';
import { ViewContractEntity } from 'src/engine/metadata-modules/view/entities/view-contract.entity';
import { ViewContractStatus } from 'src/engine/metadata-modules/view/enums/view-contract-status.enum';
import {
  ViewException,
  ViewExceptionCode,
} from 'src/engine/metadata-modules/view/exceptions/view.exception';
import { type CompleteViewContract } from 'src/engine/metadata-modules/view/types/complete-view-contract.type';
import { type ViewContractInput } from 'src/engine/metadata-modules/view/types/view-contract-input.type';
import { type ViewContractRow } from 'src/engine/metadata-modules/view/types/view-contract-row.type';
import { buildViewContractTaskContent } from 'src/engine/metadata-modules/view/utils/build-view-contract-task-content.util';
import { findFinalTaskStatuses } from 'src/engine/metadata-modules/view/utils/find-final-task-statuses.util';
import { findMissingViewContractItems } from 'src/engine/metadata-modules/view/utils/find-missing-view-contract-items.util';
import { findTeamFlatViews } from 'src/engine/metadata-modules/view/utils/find-team-flat-views.util';
import { findViewContractEventsWithoutTrigger } from 'src/engine/metadata-modules/view/utils/find-view-contract-events-without-trigger.util';
import {
  addDaysToUtcDate,
  getViewContractArchiveDate,
  isViewContractExpired,
} from 'src/engine/metadata-modules/view/utils/get-view-contract-archive-date.util';
import { isViewContractExempt } from 'src/engine/metadata-modules/view/utils/is-view-contract-exempt.util';
import { lockViewContract } from 'src/engine/metadata-modules/view/utils/lock-view-contract.util';
import { syncViewContractTask } from 'src/engine/metadata-modules/view/utils/sync-view-contract-task.util';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { buildSystemAuthContext } from 'src/engine/twenty-orm/utils/build-system-auth-context.util';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { InjectWorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/inject-workspace-scoped-repository.decorator';
import { WorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/workspace-scoped-repository';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';

const DAY_IN_MS = 24 * 60 * 60 * 1000;

type ViewContractContext = { workspaceId: string };

// The caller owns a contract that names no owner. API keys and apps have no
// member, so they still have to name one.
type ViewContractWriteContext = ViewContractContext & {
  userWorkspaceId?: string;
};

// Kept among the warnings of the task, next to those of the select options
const EXPIRY_WARNING_PREFIX = 'Su contrato caduca el ';

type ViewContractProblem = {
  message: string;
  userFriendlyMessage: MessageDescriptor;
};

type ViewContractResult = {
  status: ViewContractStatus;
  missingTriggers: string[];
};

type ContractResponsible = {
  type: 'AGENT' | 'SKILL' | 'WORKFLOW' | 'INTEGRATION';
  reference: string;
};

const UPSERT_VIEW_CONTRACT_SQL = `INSERT INTO "core"."viewContract"
  ("workspaceId", "viewId", "purpose", "universe", "fieldSources", "events", "responsible",
   "ownerWorkspaceMemberId", "expectedFreshnessDays", "expiresOn", "status", "statusChangedAt", "lastReviewedAt")
VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9, $10, $11, now(), now())
ON CONFLICT ("workspaceId", "viewId") DO UPDATE SET
  "purpose" = EXCLUDED."purpose",
  "universe" = EXCLUDED."universe",
  "fieldSources" = EXCLUDED."fieldSources",
  "events" = EXCLUDED."events",
  "responsible" = EXCLUDED."responsible",
  "ownerWorkspaceMemberId" = EXCLUDED."ownerWorkspaceMemberId",
  "expectedFreshnessDays" = EXCLUDED."expectedFreshnessDays",
  "expiresOn" = EXCLUDED."expiresOn",
  -- The body records that the owner was warned: another date needs a new warning
  "taskBody" = CASE
    WHEN "viewContract"."expiresOn" IS DISTINCT FROM EXCLUDED."expiresOn"
      AND strpos("viewContract"."taskBody", '${EXPIRY_WARNING_PREFIX}') > 0 THEN NULL
    ELSE "viewContract"."taskBody"
  END,
  "status" = EXCLUDED."status",
  "statusChangedAt" = CASE
    WHEN "viewContract"."status" = EXCLUDED."status" THEN "viewContract"."statusChangedAt"
    ELSE now()
  END,
  "lastReviewedAt" = now(),
  "updatedAt" = now()`;

@Injectable()
export class ViewContractService {
  private readonly coreWorkflowRepository: WorkspaceScopedRepository<WorkflowEntity>;

  constructor(
    @InjectWorkspaceScopedRepository(ViewContractEntity)
    private readonly viewContractRepository: WorkspaceScopedRepository<ViewContractEntity>,
    private readonly workspaceCacheService: WorkspaceCacheService,
    private readonly workspaceOrmManager: WorkspaceOrmManager,
    private readonly twentyConfigService: TwentyConfigService,
    @InjectDataSource() dataSource: DataSource,
  ) {
    this.coreWorkflowRepository = new WorkspaceScopedRepository(
      dataSource.getRepository(WorkflowEntity),
    );
  }

  findByViewId(
    viewId: string,
    { workspaceId }: ViewContractContext,
  ): Promise<ViewContractEntity | null> {
    return this.viewContractRepository.findOneBy(workspaceId, { viewId });
  }

  // null unless the view is a team view of this workspace that needs a banner
  async findBanner(
    viewId: string,
    {
      workspaceId,
      userWorkspaceId,
    }: ViewContractContext & { userWorkspaceId: string },
  ): Promise<ViewContractBannerDTO | null> {
    const isTeamView = (await this.findTeamViews(workspaceId)).some(
      ({ id }) => id === viewId,
    );
    const contract = isTeamView
      ? await this.findByViewId(viewId, { workspaceId })
      : null;

    // The 2.51 backfill gave every hand-made team view an empty contract: until
    // someone declares it, only its owner is told, with a task
    if (
      !isDefined(contract?.purpose) ||
      (contract.status !== ViewContractStatus.STALE &&
        contract.status !== ViewContractStatus.INCOMPLETE)
    ) {
      return null;
    }

    const {
      id,
      status,
      statusChangedAt,
      events,
      ownerWorkspaceMemberId,
      lastDataChangeAt,
    } = contract;
    const { flatWorkspaceMemberMaps } =
      await this.workspaceCacheService.getOrRecompute(workspaceId, [
        'flatWorkspaceMemberMaps',
      ]);
    const owner = isDefined(ownerWorkspaceMemberId)
      ? flatWorkspaceMemberMaps.byId[ownerWorkspaceMemberId]
      : undefined;
    const ownerName =
      `${owner?.name?.firstName ?? ''} ${owner?.name?.lastName ?? ''}`.trim() ||
      (owner?.userEmail ?? null);

    return {
      status,
      daysWithoutDataChanges: isDefined(lastDataChangeAt)
        ? Math.floor((Date.now() - lastDataChangeAt.getTime()) / DAY_IN_MS)
        : null,
      missingEventNames:
        status === ViewContractStatus.INCOMPLETE
          ? (await this.loadMissingTriggersFinder(workspaceId))(events)
          : [],
      ownerName,
      isOwnedByCurrentMember:
        isDefined(ownerWorkspaceMemberId) &&
        flatWorkspaceMemberMaps.idByUserWorkspaceId[userWorkspaceId] ===
          ownerWorkspaceMemberId,
      statusKey: createHash('sha256')
        .update(`${id}:${status}:${statusChangedAt?.toISOString()}`)
        .digest('hex'),
    };
  }

  // Team views with their contract. Exempt views are left out unless they have one.
  async findTeamViewContracts({
    workspaceId,
  }: ViewContractContext): Promise<
    { view: FlatView; contract: ViewContractEntity | null }[]
  > {
    const contractByViewId = new Map(
      (await this.viewContractRepository.find(workspaceId)).map((contract) => [
        contract.viewId,
        contract,
      ]),
    );

    return (await this.findTeamViews(workspaceId))
      .map((view) => ({
        view,
        contract: contractByViewId.get(view.id) ?? null,
      }))
      .filter(
        ({ view, contract }) =>
          isDefined(contract) || !isViewContractExempt(view),
      );
  }

  // Archiving makes a view unlisted and gives it to the owner of its contract,
  // so nobody else gets it back
  async findArchivedViewContracts({
    workspaceId,
    userWorkspaceId,
  }: ViewContractWriteContext): Promise<
    { view: FlatView; contract: ViewContractEntity }[]
  > {
    if (!isDefined(userWorkspaceId)) {
      return [];
    }

    const contracts = await this.viewContractRepository.find(workspaceId, {
      where: { status: ViewContractStatus.ARCHIVED },
    });
    const { flatViewMaps } = await this.workspaceCacheService.getOrRecompute(
      workspaceId,
      ['flatViewMaps'],
    );

    return contracts.flatMap((contract) => {
      const flatView = findFlatEntityByIdInFlatEntityMaps({
        flatEntityId: contract.viewId,
        flatEntityMaps: flatViewMaps,
      });

      if (!isDefined(flatView)) {
        return [];
      }

      const view = resolveEffectiveFlatEntity({
        metadataName: 'view',
        flatEntity: flatView,
      });

      return view.visibility === ViewVisibility.UNLISTED &&
        view.createdByUserWorkspaceId === userWorkspaceId &&
        view.isActive &&
        !isDefined(view.deletedAt)
        ? [{ view, contract }]
        : [];
    });
  }

  async findByEvent(
    eventName: string,
    { workspaceId }: ViewContractContext,
  ): Promise<{ view: FlatView; contract: ViewContractEntity }[]> {
    const contracts = await this.viewContractRepository
      .createScopedQueryBuilder(workspaceId, 'viewContract')
      .andWhere('"viewContract"."events" @> :event::jsonb', {
        event: JSON.stringify([{ eventName }]),
      })
      .getMany();
    const contractByViewId = new Map(
      contracts.map((contract) => [contract.viewId, contract]),
    );

    return (await this.findTeamViews(workspaceId)).flatMap((view) => {
      const contract = contractByViewId.get(view.id);

      return isDefined(contract) ? [{ view, contract }] : [];
    });
  }

  // Called before the view is written, so a refusal leaves everything as it was.
  // Only creating or publishing a team view requires a contract, and turning a
  // widget view into a normal one publishes it: a view that already is a team
  // view can be edited without it.
  async assertViewCanBeSaved({
    workspaceId,
    userWorkspaceId,
    viewId,
    objectMetadataId,
    type,
    visibility,
    contract,
    isContractRequired,
  }: {
    workspaceId: string;
    userWorkspaceId?: string;
    viewId?: string;
    objectMetadataId?: string;
    type?: ViewType | null;
    visibility?: ViewVisibility | null;
    contract?: ViewContractInput;
    isContractRequired: boolean;
  }): Promise<void> {
    if (!isDefined(contract) && !isContractRequired) {
      return;
    }

    const existingView = isDefined(viewId)
      ? await this.findEffectiveViewOrThrow({ viewId, workspaceId })
      : undefined;
    const isTeamView =
      (visibility ?? existingView?.visibility ?? ViewVisibility.WORKSPACE) ===
      ViewVisibility.WORKSPACE;

    if (isDefined(contract)) {
      this.assertIsTeamView(isTeamView);
      await this.validateContractOrThrow({
        contract,
        viewId: existingView?.id,
        objectMetadataId: existingView?.objectMetadataId ?? objectMetadataId,
        workspaceId,
        userWorkspaceId,
      });

      return;
    }

    const isAlreadyTeamView =
      existingView?.visibility === ViewVisibility.WORKSPACE &&
      !isWidgetViewType(existingView.type);

    if (
      !isTeamView ||
      isAlreadyTeamView ||
      isWidgetViewType(type ?? existingView?.type ?? ViewType.TABLE) ||
      (isDefined(existingView) && isViewContractExempt(existingView))
    ) {
      return;
    }

    const existingContract = isDefined(existingView)
      ? await this.findByViewId(existingView.id, { workspaceId })
      : null;

    // An archived view is only published again with a new contract
    if (
      isDefined(existingContract) &&
      existingContract.status !== ViewContractStatus.ARCHIVED
    ) {
      return;
    }

    this.throwContractRequired(
      findMissingViewContractItems({
        ownerWorkspaceMemberId: await this.findDefaultOwnerId({
          workspaceId,
          userWorkspaceId,
        }),
      }),
    );
  }

  async validateAndUpsert(
    viewId: string,
    contract: ViewContractInput,
    { workspaceId, userWorkspaceId }: ViewContractWriteContext,
  ): Promise<ViewContractResult> {
    const view = await this.findEffectiveViewOrThrow({ viewId, workspaceId });

    this.assertIsTeamView(view.visibility === ViewVisibility.WORKSPACE);

    const completeContract = await this.validateContractOrThrow({
      contract,
      viewId,
      objectMetadataId: view.objectMetadataId,
      workspaceId,
      userWorkspaceId,
    });

    const findMissingTriggers =
      await this.loadMissingTriggersFinder(workspaceId);
    const missingTriggers = findMissingTriggers(completeContract.events);
    const status =
      missingTriggers.length > 0
        ? ViewContractStatus.INCOMPLETE
        : ViewContractStatus.VALID;

    await this.workspaceOrmManager.executeInWorkspaceContext(
      () =>
        this.workspaceOrmManager.runInWorkspaceTransaction(
          async (transactionScope) => {
            const previousContract = await lockViewContract(
              transactionScope,
              viewId,
            );

            await transactionScope.executeRawQuery(UPSERT_VIEW_CONTRACT_SQL, [
              workspaceId,
              viewId,
              completeContract.purpose,
              JSON.stringify(completeContract.universe),
              JSON.stringify(completeContract.fieldSources),
              JSON.stringify(completeContract.events),
              JSON.stringify(completeContract.responsible),
              completeContract.ownerWorkspaceMemberId,
              completeContract.expectedFreshnessDays,
              completeContract.expiresOn ?? null,
              status,
            ]);

            // Read again: two first saves of a view overlap without a row to lock
            const savedContract = await lockViewContract(
              transactionScope,
              viewId,
            );

            if (!isDefined(savedContract)) {
              return;
            }

            await this.syncTask({
              transactionScope,
              view,
              contract: savedContract,
              shouldDropSelectWarnings: status === ViewContractStatus.VALID,
              missingTriggers,
              isTransition: previousContract?.status !== status,
              hasOwnerChanged:
                previousContract?.ownerWorkspaceMemberId !==
                completeContract.ownerWorkspaceMemberId,
              closingReason: 'el contrato se ha guardado completo',
              now: new Date(),
            });
          },
        ),
      buildSystemAuthContext(workspaceId),
    );

    return { status, missingTriggers };
  }

  // The contract row must be locked
  async syncTask({
    transactionScope,
    view,
    contract,
    missingTriggers,
    missingResponsible,
    now,
    isExpired = false,
    shouldDropSelectWarnings = false,
    ...taskOptions
  }: {
    transactionScope: WorkspaceTransactionScope;
    view: FlatView;
    contract: ViewContractRow;
    missingTriggers: string[];
    missingResponsible?: string;
    now: Date;
    isExpired?: boolean;
    isTransition: boolean;
    hasOwnerChanged?: boolean;
    shouldDropSelectWarnings?: boolean;
    newSelectWarning?: string;
    closingReason: string;
  }): Promise<void> {
    const {
      flatWorkspaceMemberMaps,
      flatObjectMetadataMaps,
      flatFieldMetadataMaps,
    } = await this.workspaceCacheService.getOrRecompute(
      transactionScope.workspaceId,
      [
        'flatWorkspaceMemberMaps',
        'flatObjectMetadataMaps',
        'flatFieldMetadataMaps',
      ],
    );
    const { ownerWorkspaceMemberId } = contract;
    const isOwnerMember =
      isDefined(ownerWorkspaceMemberId) &&
      isDefined(flatWorkspaceMemberMaps.byId[ownerWorkspaceMemberId]);
    const archiveDate = this.getArchiveDate(contract);
    const missingItems = this.findMissingItems(contract);
    const expiryWarning = this.buildExpiryWarning(contract, now);
    const isExpiryWarningKept =
      isDefined(expiryWarning) &&
      contract.selectWarnings.includes(expiryWarning);

    await syncViewContractTask({
      ...taskOptions,
      transactionScope,
      // A valid contract that is about to expire keeps its task open, and the
      // warning about a date that is no longer the expiry date goes away
      shouldDropSelectWarnings:
        shouldDropSelectWarnings && !isExpiryWarningKept,
      contract: {
        ...contract,
        selectWarnings: contract.selectWarnings.filter(
          (warning) =>
            warning === expiryWarning ||
            (!warning.startsWith(EXPIRY_WARNING_PREFIX) &&
              !(shouldDropSelectWarnings && isExpiryWarningKept)),
        ),
      },
      assigneeId: isOwnerMember ? ownerWorkspaceMemberId : null,
      finalTaskStatuses: findFinalTaskStatuses({
        flatObjectMetadataMaps,
        flatFieldMetadataMaps,
      }),
      buildContent: (selectWarnings) => {
        const content = buildViewContractTaskContent({
          view,
          contract,
          missingItems,
          missingTriggers,
          missingResponsible,
          selectWarnings,
          isArchivingEnabled:
            this.twentyConfigService.get('VIEW_CONTRACT_ARCHIVE_AFTER_DAYS') >
            0,
          archiveWarningDate:
            isDefined(archiveDate) &&
            addDaysToUtcDate(now, VIEW_CONTRACT_ARCHIVE_WARNING_DAYS) >=
              archiveDate
              ? archiveDate
              : null,
          isExpired,
        });
        const hasOnlyWarnings =
          contract.status === ViewContractStatus.VALID ||
          (contract.status === ViewContractStatus.INCOMPLETE &&
            missingItems.length === 0 &&
            missingTriggers.length === 0 &&
            !isDefined(missingResponsible));

        return hasOnlyWarnings &&
          isDefined(expiryWarning) &&
          selectWarnings.includes(expiryWarning)
          ? {
              ...content,
              title: `La vista «${view.name}» dejará de estar compartida: su contrato caduca el ${contract.expiresOn}`,
            }
          : content;
      },
    });
  }

  // Undefined once the task has said it, so a task its owner finished is not
  // written again for the same date
  findNewExpiryWarning(
    contract: ViewContractRow,
    now: Date,
  ): string | undefined {
    const expiryWarning = this.buildExpiryWarning(contract, now);

    return isDefined(expiryWarning) &&
      !contract.taskBody?.includes(expiryWarning)
      ? expiryWarning
      : undefined;
  }

  private buildExpiryWarning(
    { status, expiresOn }: ViewContractRow,
    now: Date,
  ): string | undefined {
    return status !== ViewContractStatus.ARCHIVED &&
      isDefined(expiresOn) &&
      expiresOn <= addDaysToUtcDate(now, VIEW_CONTRACT_ARCHIVE_WARNING_DAYS)
      ? `${EXPIRY_WARNING_PREFIX}${expiresOn}. Al día siguiente la vista dejará de estar compartida con el equipo. Para evitarlo, cambia la fecha de caducidad o quítala.`
      : undefined;
  }

  getArchiveDate(
    contract: Pick<ViewContractRow, 'status' | 'statusChangedAt'>,
  ): string | null {
    return getViewContractArchiveDate({
      contract,
      archiveAfterDays: this.twentyConfigService.get(
        'VIEW_CONTRACT_ARCHIVE_AFTER_DAYS',
      ),
    });
  }

  // Only the contracts written by the 2.51 backfill lack any
  findMissingItems(contract: ViewContractRow): string[] {
    return findMissingViewContractItems(contract as Partial<ViewContractInput>);
  }

  private async findTeamViews(workspaceId: string): Promise<FlatView[]> {
    const { flatViewMaps } = await this.workspaceCacheService.getOrRecompute(
      workspaceId,
      ['flatViewMaps'],
    );

    return findTeamFlatViews(flatViewMaps);
  }

  private assertIsTeamView(isTeamView: boolean): void {
    if (!isTeamView) {
      throw new ViewException(
        'Only team views (visibility WORKSPACE) have a contract',
        ViewExceptionCode.INVALID_VIEW_DATA,
        { userFriendlyMessage: msg`Only team views have a contract.` },
      );
    }
  }

  private throwContractRequired(missingItems: string[]): never {
    throw new ViewException(
      `A team view (visibility WORKSPACE) needs a contract. Missing: ${missingItems.join(', ')}`,
      ViewExceptionCode.VIEW_CONTRACT_REQUIRED,
      {
        userFriendlyMessage: msg`A team view needs a contract that says who keeps it up to date.`,
      },
    );
  }

  private async findEffectiveViewOrThrow({
    viewId,
    workspaceId,
  }: {
    viewId: string;
    workspaceId: string;
  }): Promise<FlatView> {
    const { flatViewMaps } = await this.workspaceCacheService.getOrRecompute(
      workspaceId,
      ['flatViewMaps'],
    );
    const flatView = findFlatEntityByIdInFlatEntityMaps({
      flatEntityId: viewId,
      flatEntityMaps: flatViewMaps,
    });

    if (!isDefined(flatView) || isDefined(flatView.deletedAt)) {
      throw new ViewException(
        `View with id ${viewId} not found`,
        ViewExceptionCode.VIEW_NOT_FOUND,
      );
    }

    return resolveEffectiveFlatEntity({
      metadataName: 'view',
      flatEntity: flatView,
    });
  }

  private async findDefaultOwnerId({
    workspaceId,
    userWorkspaceId,
  }: ViewContractWriteContext): Promise<string | undefined> {
    if (!isDefined(userWorkspaceId)) {
      return undefined;
    }

    const { flatWorkspaceMemberMaps } =
      await this.workspaceCacheService.getOrRecompute(workspaceId, [
        'flatWorkspaceMemberMaps',
      ]);

    return flatWorkspaceMemberMaps.idByUserWorkspaceId[userWorkspaceId];
  }

  private async validateContractOrThrow({
    contract,
    viewId,
    objectMetadataId,
    workspaceId,
    userWorkspaceId,
  }: {
    contract: ViewContractInput;
    viewId?: string;
    objectMetadataId?: string;
  } & ViewContractWriteContext): Promise<CompleteViewContract> {
    const {
      flatFieldMetadataMaps,
      flatObjectMetadataMaps,
      flatWorkspaceMemberMaps,
    } = await this.workspaceCacheService.getOrRecompute(workspaceId, [
      'flatFieldMetadataMaps',
      'flatObjectMetadataMaps',
      'flatWorkspaceMemberMaps',
    ]);

    const contractWithOwner = {
      ...contract,
      ownerWorkspaceMemberId:
        contract.ownerWorkspaceMemberId ??
        (await this.findDefaultOwnerId({ workspaceId, userWorkspaceId })),
    };
    const missingItems = findMissingViewContractItems(contractWithOwner);

    if (missingItems.length > 0) {
      this.throwContractRequired(missingItems);
    }

    const completeContract = contractWithOwner as CompleteViewContract;
    const problems: ViewContractProblem[] = [];

    const objectNameSingular = isDefined(objectMetadataId)
      ? findFlatEntityByIdInFlatEntityMaps({
          flatEntityId: objectMetadataId,
          flatEntityMaps: flatObjectMetadataMaps,
        })?.nameSingular
      : undefined;

    if (completeContract.universe.objectNameSingular !== objectNameSingular) {
      problems.push({
        message: `universe.objectNameSingular "${completeContract.universe.objectNameSingular}" is not the object of the view ("${objectNameSingular}")`,
        userFriendlyMessage: msg`The contract describes a different object from the one the view shows.`,
      });
    }

    const objectFieldNames = new Set(
      Object.values(flatFieldMetadataMaps.byUniversalIdentifier)
        .filter(isDefined)
        .filter((field) => field.objectMetadataId === objectMetadataId)
        .map((field) => field.name),
    );
    const contractFieldNames = [
      ...completeContract.fieldSources.map(({ fieldName }) => fieldName),
      ...completeContract.events.flatMap(({ fieldNames }) => fieldNames),
    ];

    for (const fieldName of new Set(contractFieldNames)) {
      if (!objectFieldNames.has(fieldName)) {
        problems.push({
          message: `field "${fieldName}" does not exist on "${objectNameSingular}"`,
          userFriendlyMessage: msg`The field "${fieldName}" does not exist on the object of the view.`,
        });
      }
    }

    if (
      !isDefined(
        flatWorkspaceMemberMaps.byId[completeContract.ownerWorkspaceMemberId],
      )
    ) {
      problems.push({
        message: `owner ${completeContract.ownerWorkspaceMemberId} is not a member of the workspace`,
        userFriendlyMessage: msg`The owner is not a member of the workspace. Choose another one.`,
      });
    }

    if (isViewContractExpired(completeContract.expiresOn, new Date())) {
      problems.push({
        message: `expiresOn ${completeContract.expiresOn} has already passed, move it to a later date or remove it`,
        userFriendlyMessage: msg`The expiry date of the contract has already passed. Choose a later one or remove it.`,
      });
    }

    const findVisibleResponsibleIds = await this.buildVisibleResponsibleFinder({
      workspaceId,
      userWorkspaceId,
    });
    const findResponsibleIds = await this.buildResponsibleFinder(workspaceId);
    const storedContract = isDefined(viewId)
      ? await this.findByViewId(viewId, { workspaceId })
      : null;
    const responsibles: {
      responsible?: ContractResponsible;
      storedResponsibles: (ContractResponsible | null | undefined)[];
      userFriendlyMessage: MessageDescriptor;
    }[] = [
      {
        responsible: completeContract.responsible,
        storedResponsibles: [storedContract?.responsible],
        userFriendlyMessage: msg`The agent, skill or workflow that keeps the view up to date does not exist or is private. Choose another one.`,
      },
      ...completeContract.events.map(({ eventName, responsible }) => ({
        responsible,
        storedResponsibles: (storedContract?.events ?? [])
          .filter((storedEvent) => storedEvent.eventName === eventName)
          .map((storedEvent) => storedEvent.responsible),
        userFriendlyMessage: msg`The agent or workflow that reacts to "${eventName}" does not exist or is private. Choose another one.`,
      })),
    ];

    for (const {
      responsible,
      storedResponsibles,
      userFriendlyMessage,
    } of responsibles) {
      if (!isDefined(responsible) || responsible.type === 'INTEGRATION') {
        continue;
      }

      const isUnchangedReference = storedResponsibles.some(
        (stored) =>
          stored?.type === responsible.type &&
          stored.reference === responsible.reference,
      );

      // Looking up an unchanged workflow name would tell whether somebody now
      // has a private workflow called like that, so it is kept as it was
      if (
        isUnchangedReference &&
        responsible.type === 'WORKFLOW' &&
        !isValidUuid(responsible.reference)
      ) {
        continue;
      }

      const responsibleIds = isUnchangedReference
        ? findResponsibleIds(responsible)
        : findVisibleResponsibleIds(responsible);

      if (responsibleIds.length === 0) {
        problems.push({
          message: `${responsible.type.toLowerCase()} "${responsible.reference}" does not exist`,
          userFriendlyMessage,
        });
      }
    }

    if (problems.length > 0) {
      throw new ViewException(
        `The view contract is not valid: ${[
          ...new Set(problems.map(({ message }) => message)),
        ].join('; ')}`,
        ViewExceptionCode.INVALID_VIEW_DATA,
        { userFriendlyMessage: problems[0].userFriendlyMessage },
      );
    }

    return completeContract;
  }

  // With a caller, a private workflow they cannot see counts as missing. Without
  // one, every workflow counts.
  async loadMissingTriggersFinder(
    workspaceId: string,
    caller?: { userWorkspaceId: string | undefined },
  ): Promise<(events: CompleteViewContract['events']) => string[]> {
    const { workflowAutomatedTriggerMaps, flatAgentMaps } =
      await this.workspaceCacheService.getOrRecompute(workspaceId, [
        'workflowAutomatedTriggerMaps',
        'flatAgentMaps',
      ]);
    const findResponsibleIds = isDefined(caller)
      ? await this.buildVisibleResponsibleFinder({ workspaceId, ...caller })
      : await this.buildResponsibleFinder(workspaceId);

    return (events) =>
      findViewContractEventsWithoutTrigger({
        events,
        workflowAutomatedTriggerMaps,
        flatAgentMaps,
        findResponsibleIds,
      });
  }

  // Every workflow counts: a private one still exists. The task does not name a
  // workflow: it can have been private, and people without VIEWS read tasks
  async loadMissingResponsibleFinder(
    workspaceId: string,
  ): Promise<
    (responsible: ContractResponsible | null | undefined) => string | undefined
  > {
    const findResponsibleIds = await this.buildResponsibleFinder(workspaceId);

    return (responsible) =>
      isDefined(responsible) &&
      responsible.type !== 'INTEGRATION' &&
      findResponsibleIds(responsible).length === 0
        ? responsible.type === 'WORKFLOW'
          ? 'el flujo de trabajo responsable'
          : `el responsable «${responsible.reference}»`
        : undefined;
  }

  // A private workflow the caller cannot see gets the answer of one that does
  // not exist. Read from the table: changing the visibility of a workflow does
  // not refresh its cache
  private async buildVisibleResponsibleFinder({
    workspaceId,
    userWorkspaceId,
  }: ViewContractWriteContext): Promise<
    (responsible: ContractResponsible) => string[]
  > {
    const findResponsibleIds = await this.buildResponsibleFinder(workspaceId);
    const visibleWorkflowIds = new Set(
      (
        await this.coreWorkflowRepository.find(workspaceId, {
          where: buildCoreWorkflowVisibilityWhere({ userWorkspaceId }),
          select: { id: true },
        })
      ).map(({ id }) => id),
    );

    return (responsible) =>
      findResponsibleIds(responsible).filter(
        (id) => responsible.type !== 'WORKFLOW' || visibleWorkflowIds.has(id),
      );
  }

  private async buildResponsibleFinder(
    workspaceId: string,
  ): Promise<(responsible: ContractResponsible) => string[]> {
    const { flatAgentMaps, flatSkillMaps, flatWorkflowMaps } =
      await this.workspaceCacheService.getOrRecompute(workspaceId, [
        'flatAgentMaps',
        'flatSkillMaps',
        'flatWorkflowMaps',
      ]);

    return ({ type, reference }) => {
      switch (type) {
        case 'AGENT':
          return Object.values(flatAgentMaps.byUniversalIdentifier)
            .filter(isDefined)
            .filter(
              ({ id, name, label, deletedAt }) =>
                !isDefined(deletedAt) && [id, name, label].includes(reference),
            )
            .map(({ id }) => id);
        case 'SKILL':
          return Object.values(flatSkillMaps.byUniversalIdentifier)
            .filter(isDefined)
            .filter(({ id, name, label }) =>
              [id, name, label].includes(reference),
            )
            .map(({ id }) => id);
        case 'WORKFLOW':
          return Object.values(flatWorkflowMaps.byUniversalIdentifier)
            .filter(isDefined)
            .filter(({ id, name, workspaceWorkflowId }) =>
              [id, name, workspaceWorkflowId].includes(reference),
            )
            .map(({ id }) => id);
        case 'INTEGRATION':
          return [];
      }
    };
  }
}
