import { Injectable } from '@nestjs/common';

import { type MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { ViewType, ViewVisibility } from 'twenty-shared/types';
import { isDefined, isWidgetViewType } from 'twenty-shared/utils';
import { Like } from 'typeorm';

import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { type FlatView } from 'src/engine/metadata-modules/flat-view/types/flat-view.type';
import { resolveEffectiveFlatEntity } from 'src/engine/metadata-modules/overrides/utils/resolve-effective-flat-entity.util';
import { ViewContractEntity } from 'src/engine/metadata-modules/view/entities/view-contract.entity';
import { ViewContractStatus } from 'src/engine/metadata-modules/view/enums/view-contract-status.enum';
import {
  ViewException,
  ViewExceptionCode,
} from 'src/engine/metadata-modules/view/exceptions/view.exception';
import { type CompleteViewContract } from 'src/engine/metadata-modules/view/types/complete-view-contract.type';
import { type ViewContractInput } from 'src/engine/metadata-modules/view/types/view-contract-input.type';
import { createViewContractTask } from 'src/engine/metadata-modules/view/utils/create-view-contract-task.util';
import { findMissingViewContractItems } from 'src/engine/metadata-modules/view/utils/find-missing-view-contract-items.util';
import { findTeamFlatViews } from 'src/engine/metadata-modules/view/utils/find-team-flat-views.util';
import { findViewContractEventsWithoutTrigger } from 'src/engine/metadata-modules/view/utils/find-view-contract-events-without-trigger.util';
import { isViewContractExempt } from 'src/engine/metadata-modules/view/utils/is-view-contract-exempt.util';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { buildSystemAuthContext } from 'src/engine/twenty-orm/utils/build-system-auth-context.util';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { InjectWorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/inject-workspace-scoped-repository.decorator';
import { WorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/workspace-scoped-repository';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';

type ViewContractContext = { workspaceId: string };

// The caller owns a contract that names no owner. API keys and apps have no
// member, so they still have to name one.
type ViewContractWriteContext = ViewContractContext & {
  userWorkspaceId?: string;
};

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

// Waits for an overlapping save, so the owner it returns is the committed one
const LOCK_VIEW_CONTRACT_SQL = `SELECT "ownerWorkspaceMemberId" FROM "core"."viewContract"
WHERE "workspaceId" = $1 AND "viewId" = $2
FOR UPDATE`;

const UPSERT_VIEW_CONTRACT_SQL = `INSERT INTO "core"."viewContract"
  ("workspaceId", "viewId", "purpose", "universe", "fieldSources", "events", "responsible",
   "ownerWorkspaceMemberId", "expectedFreshnessDays", "expiresOn", "status", "lastReviewedAt")
VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9, $10, $11, now())
ON CONFLICT ("workspaceId", "viewId") DO UPDATE SET
  "purpose" = EXCLUDED."purpose",
  "universe" = EXCLUDED."universe",
  "fieldSources" = EXCLUDED."fieldSources",
  "events" = EXCLUDED."events",
  "responsible" = EXCLUDED."responsible",
  "ownerWorkspaceMemberId" = EXCLUDED."ownerWorkspaceMemberId",
  "expectedFreshnessDays" = EXCLUDED."expectedFreshnessDays",
  "expiresOn" = EXCLUDED."expiresOn",
  "status" = EXCLUDED."status",
  "lastReviewedAt" = now(),
  "updatedAt" = now()`;

@Injectable()
export class ViewContractService {
  constructor(
    @InjectWorkspaceScopedRepository(ViewContractEntity)
    private readonly viewContractRepository: WorkspaceScopedRepository<ViewContractEntity>,
    private readonly workspaceCacheService: WorkspaceCacheService,
    private readonly workspaceOrmManager: WorkspaceOrmManager,
  ) {}

  findByViewId(
    viewId: string,
    { workspaceId }: ViewContractContext,
  ): Promise<ViewContractEntity | null> {
    return this.viewContractRepository.findOneBy(workspaceId, { viewId });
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
  // Only creating or publishing a team view requires a contract: a view that
  // already is one can be edited without it.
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
        objectMetadataId: existingView?.objectMetadataId ?? objectMetadataId,
        workspaceId,
        userWorkspaceId,
      });

      return;
    }

    if (
      !isTeamView ||
      existingView?.visibility === ViewVisibility.WORKSPACE ||
      isWidgetViewType(type ?? existingView?.type ?? ViewType.TABLE) ||
      (isDefined(existingView) && isViewContractExempt(existingView)) ||
      (isDefined(existingView) &&
        isDefined(await this.findByViewId(existingView.id, { workspaceId })))
    ) {
      return;
    }

    this.throwContractRequired(findMissingViewContractItems({}));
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
      objectMetadataId: view.objectMetadataId,
      workspaceId,
      userWorkspaceId,
    });

    const missingTriggers = await this.findMissingTriggers({
      events: completeContract.events,
      workspaceId,
    });
    const status =
      missingTriggers.length > 0
        ? ViewContractStatus.INCOMPLETE
        : ViewContractStatus.VALID;

    await this.workspaceOrmManager.executeInWorkspaceContext(
      () =>
        this.workspaceOrmManager.runInWorkspaceTransaction(
          async (transactionScope) => {
            const [previousContract] = await transactionScope.executeRawQuery(
              LOCK_VIEW_CONTRACT_SQL,
              [workspaceId, viewId],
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

            if (missingTriggers.length > 0) {
              await this.createOrReuseMissingTriggersTask({
                transactionScope,
                view,
                missingTriggers,
                ownerWorkspaceMemberId: completeContract.ownerWorkspaceMemberId,
                previousOwnerWorkspaceMemberId:
                  previousContract?.ownerWorkspaceMemberId as
                    | string
                    | null
                    | undefined,
              });
            }
          },
        ),
      buildSystemAuthContext(workspaceId),
    );

    return { status, missingTriggers };
  }

  // The contract row is locked by now, so two saves of the same view cannot
  // both miss the open task.
  private async createOrReuseMissingTriggersTask({
    transactionScope,
    view,
    missingTriggers,
    ownerWorkspaceMemberId,
    previousOwnerWorkspaceMemberId,
  }: {
    transactionScope: WorkspaceTransactionScope;
    view: FlatView;
    missingTriggers: string[];
    ownerWorkspaceMemberId: string;
    previousOwnerWorkspaceMemberId?: string | null;
  }): Promise<void> {
    // LEAN-DEBT: the task is recognised by this line of its body, so removing
    // it allows a second task. Upgrade path: a task id on the contract.
    const reference = `Vista ${view.id}, sin disparador activo para ${[
      ...missingTriggers,
    ]
      .sort()
      .map((eventName) => `«${eventName}»`)
      .join(', ')}.`;
    const taskRepository = transactionScope.getRepository('task', {
      shouldBypassPermissionChecks: true,
    });
    const viewTasks = await taskRepository.find({
      where: { bodyV2: { markdown: Like(`%${view.id}%`) } },
    });
    const openTask = viewTasks.find(
      ({ status, bodyV2 }) =>
        status !== 'DONE' && bodyV2?.markdown?.includes(reference),
    );

    if (!isDefined(openTask)) {
      await createViewContractTask({
        transactionScope,
        title: `Completa el contrato de la vista «${view.name}»: sin disparador activo para ${missingTriggers.join(', ')}`,
        body: reference,
        ownerWorkspaceMemberId,
      });

      return;
    }

    if (previousOwnerWorkspaceMemberId !== ownerWorkspaceMemberId) {
      await taskRepository.update(openTask.id, {
        assigneeId: ownerWorkspaceMemberId,
      });
    }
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

  private async validateContractOrThrow({
    contract,
    objectMetadataId,
    workspaceId,
    userWorkspaceId,
  }: {
    contract: ViewContractInput;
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
        (isDefined(userWorkspaceId)
          ? flatWorkspaceMemberMaps.idByUserWorkspaceId[userWorkspaceId]
          : undefined),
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

    const findResponsibleIds = await this.buildResponsibleFinder(workspaceId);
    const responsibles: {
      responsible?: ContractResponsible;
      userFriendlyMessage: MessageDescriptor;
    }[] = [
      {
        responsible: completeContract.responsible,
        userFriendlyMessage: msg`The agent, skill or workflow that keeps the view up to date does not exist. Choose another one.`,
      },
      ...completeContract.events.map(({ eventName, responsible }) => ({
        responsible,
        userFriendlyMessage: msg`The agent or workflow that reacts to "${eventName}" does not exist. Choose another one.`,
      })),
    ];

    for (const { responsible, userFriendlyMessage } of responsibles) {
      if (
        isDefined(responsible) &&
        responsible.type !== 'INTEGRATION' &&
        findResponsibleIds(responsible).length === 0
      ) {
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

  async findMissingTriggers({
    events,
    workspaceId,
  }: {
    events: CompleteViewContract['events'];
    workspaceId: string;
  }): Promise<string[]> {
    const { workflowAutomatedTriggerMaps, flatAgentMaps } =
      await this.workspaceCacheService.getOrRecompute(workspaceId, [
        'workflowAutomatedTriggerMaps',
        'flatAgentMaps',
      ]);

    return findViewContractEventsWithoutTrigger({
      events,
      workflowAutomatedTriggerMaps,
      flatAgentMaps,
      findResponsibleIds: await this.buildResponsibleFinder(workspaceId),
    });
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
