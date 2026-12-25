import { Injectable } from '@nestjs/common';

import { t } from '@lingui/core/macro';
import {
  AggregateOperations,
  ViewCalendarLayout,
  ViewType,
  ViewVisibility,
} from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

import { ApplicationService } from 'src/engine/core-modules/application/application.service';
import { type FlatApplication } from 'src/engine/core-modules/application/types/flat-application.type';
import { WorkspaceManyOrAllFlatEntityMapsCacheService } from 'src/engine/metadata-modules/flat-entity/services/workspace-many-or-all-flat-entity-maps-cache.service';
import { type AllFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/all-flat-entity-maps.type';
import { type FlatEntityToCreateDeleteUpdate } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-to-create-delete-update.type';
import { findFlatEntityByIdInFlatEntityMapsOrThrow } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps-or-throw.util';
import {
  buildCompleteViewChildrenFlatOperations,
  type CompleteViewFieldSpec,
  type CompleteViewFilterSpec,
  type CompleteViewSortSpec,
} from 'src/engine/metadata-modules/flat-view/utils/build-complete-view-children-flat-operations.util';
import { fromCreateViewInputToFlatViewToCreate } from 'src/engine/metadata-modules/flat-view/utils/from-create-view-input-to-flat-view-to-create.util';
import { fromUpdateViewInputToFlatViewToUpdateOrThrow } from 'src/engine/metadata-modules/flat-view/utils/from-update-view-input-to-flat-view-to-update-or-throw.util';
import { resolveEffectiveFlatEntity } from 'src/engine/metadata-modules/overrides/utils/resolve-effective-flat-entity.util';
import { type UpdateViewInput } from 'src/engine/metadata-modules/view/dtos/inputs/update-view.input';
import { ViewDTO } from 'src/engine/metadata-modules/view/dtos/view.dto';
import {
  ViewException,
  ViewExceptionCode,
} from 'src/engine/metadata-modules/view/exceptions/view.exception';
import { ViewContractService } from 'src/engine/metadata-modules/view/services/view-contract.service';
import { ViewService } from 'src/engine/metadata-modules/view/services/view.service';
import { type ViewContractInput } from 'src/engine/metadata-modules/view/types/view-contract-input.type';
import { WorkspaceMigrationBuilderException } from 'src/engine/workspace-manager/workspace-migration/exceptions/workspace-migration-builder-exception';
import { WorkspaceMigrationValidateBuildAndRunService } from 'src/engine/workspace-manager/workspace-migration/services/workspace-migration-validate-build-and-run-service';

type ViewUpsertFlatEntityOperations = {
  view?: FlatEntityToCreateDeleteUpdate<'view'>;
  viewGroup?: FlatEntityToCreateDeleteUpdate<'viewGroup'>;
  viewField?: FlatEntityToCreateDeleteUpdate<'viewField'>;
  viewFilter?: FlatEntityToCreateDeleteUpdate<'viewFilter'>;
  viewSort?: FlatEntityToCreateDeleteUpdate<'viewSort'>;
};

type ViewUpsertRootOperations = Pick<
  ViewUpsertFlatEntityOperations,
  'view' | 'viewGroup'
> & {
  viewId: string;
  viewUniversalIdentifier?: string;
};

// Backs the AI view write tools: upserts a view together with its
// fields, filters and sorts in a single workspace migration.
@Injectable()
export class CompleteViewUpsertService {
  constructor(
    private readonly viewService: ViewService,
    private readonly workspaceMigrationValidateBuildAndRunService: WorkspaceMigrationValidateBuildAndRunService,
    private readonly flatEntityMapsCacheService: WorkspaceManyOrAllFlatEntityMapsCacheService,
    private readonly applicationService: ApplicationService,
    private readonly viewContractService: ViewContractService,
  ) {}

  async upsertCompleteView({
    workspaceId,
    userWorkspaceId,
    existingViewId,
    objectMetadataId,
    name,
    icon,
    type,
    visibility,
    mainGroupByFieldMetadataId,
    kanbanAggregateOperation,
    kanbanAggregateOperationFieldMetadataId,
    calendarLayout,
    calendarFieldMetadataId,
    calendarEndFieldMetadataId,
    fields,
    filters,
    sorts,
    contract,
  }: {
    workspaceId: string;
    userWorkspaceId?: string;
    existingViewId?: string;
    objectMetadataId?: string;
    name?: string;
    icon?: string;
    type?: ViewType;
    visibility?: ViewVisibility;
    mainGroupByFieldMetadataId?: string;
    kanbanAggregateOperation?: AggregateOperations;
    kanbanAggregateOperationFieldMetadataId?: string;
    calendarLayout?: ViewCalendarLayout;
    calendarFieldMetadataId?: string;
    calendarEndFieldMetadataId?: string;
    fields?: CompleteViewFieldSpec[];
    filters?: CompleteViewFilterSpec[];
    sorts?: CompleteViewSortSpec[];
    contract?: ViewContractInput;
  }): Promise<ViewDTO> {
    await this.viewContractService.assertViewCanBeSaved({
      workspaceId,
      userWorkspaceId,
      viewId: existingViewId,
      objectMetadataId,
      type,
      visibility,
      contract,
      isContractRequired: true,
    });

    const { workspaceCustomFlatApplication } =
      await this.applicationService.findWorkspaceTwentyStandardAndCustomApplicationOrThrow(
        {
          workspaceId,
        },
      );

    const applicationUniversalIdentifier =
      workspaceCustomFlatApplication.universalIdentifier;

    const {
      flatFieldMetadataMaps,
      flatObjectMetadataMaps,
      flatViewMaps,
      flatViewGroupMaps,
      flatViewFieldMaps,
      flatViewFilterMaps,
      flatViewSortMaps,
      flatViewFieldGroupMaps,
      flatViewFilterGroupMaps,
    } =
      await this.flatEntityMapsCacheService.getOrRecomputeManyOrAllFlatEntityMaps(
        {
          workspaceId,
          flatMapsKeys: [
            'flatFieldMetadataMaps',
            'flatObjectMetadataMaps',
            'flatViewMaps',
            'flatViewGroupMaps',
            'flatViewFieldMaps',
            'flatViewFilterMaps',
            'flatViewSortMaps',
            'flatViewFieldGroupMaps',
            'flatViewFilterGroupMaps',
          ],
        },
      );

    const isCreatingView = !isDefined(existingViewId);

    const previousVisibility = isDefined(existingViewId)
      ? resolveEffectiveFlatEntity({
          metadataName: 'view',
          flatEntity: findFlatEntityByIdInFlatEntityMapsOrThrow({
            flatEntityId: existingViewId,
            flatEntityMaps: flatViewMaps,
          }),
        }).visibility
      : ViewVisibility.WORKSPACE;

    const viewProperties = {
      name,
      icon,
      type,
      visibility,
      mainGroupByFieldMetadataId,
      kanbanAggregateOperation,
      kanbanAggregateOperationFieldMetadataId,
      calendarLayout,
      calendarFieldMetadataId,
      calendarEndFieldMetadataId,
    };

    const rootOperations = isDefined(existingViewId)
      ? this.buildUpdateViewRootOperationsOrThrow({
          updateViewInput: { id: existingViewId, ...viewProperties },
          userWorkspaceId,
          applicationUniversalIdentifier,
          flatViewMaps,
          flatViewGroupMaps,
          flatFieldMetadataMaps,
        })
      : this.buildCreateViewRootOperationsOrThrow({
          objectMetadataId,
          ...viewProperties,
          userWorkspaceId,
          flatApplication: workspaceCustomFlatApplication,
          flatFieldMetadataMaps,
          flatObjectMetadataMaps,
        });

    const { viewId, viewUniversalIdentifier } = rootOperations;

    const flatViewMapsForChildren =
      isCreatingView && isDefined(viewUniversalIdentifier)
        ? {
            ...flatViewMaps,
            universalIdentifierById: {
              ...flatViewMaps.universalIdentifierById,
              [viewId]: viewUniversalIdentifier,
            },
          }
        : flatViewMaps;

    const childrenOperations = buildCompleteViewChildrenFlatOperations({
      viewId,
      flatApplication: workspaceCustomFlatApplication,
      flatFieldMetadataMaps,
      flatViewMaps: flatViewMapsForChildren,
      flatViewFieldMaps,
      flatViewFilterMaps,
      flatViewSortMaps,
      flatViewFieldGroupMaps,
      flatViewFilterGroupMaps,
      fields,
      filters,
      sorts,
    });

    const allFlatEntityOperationByMetadataName: ViewUpsertFlatEntityOperations =
      {
        ...(isDefined(rootOperations.view)
          ? { view: rootOperations.view }
          : {}),
        ...(isDefined(rootOperations.viewGroup)
          ? { viewGroup: rootOperations.viewGroup }
          : {}),
        ...(isDefined(childrenOperations.viewField)
          ? { viewField: childrenOperations.viewField }
          : {}),
        ...(isDefined(childrenOperations.viewFilter)
          ? { viewFilter: childrenOperations.viewFilter }
          : {}),
        ...(isDefined(childrenOperations.viewSort)
          ? { viewSort: childrenOperations.viewSort }
          : {}),
      };

    const validateAndBuildResult =
      await this.workspaceMigrationValidateBuildAndRunService.validateBuildAndRunWorkspaceMigration(
        {
          allFlatEntityOperationByMetadataName,
          workspaceId,
          isSystemBuild: false,
          applicationUniversalIdentifier,
        },
      );

    if (validateAndBuildResult.status === 'fail') {
      throw new WorkspaceMigrationBuilderException(
        validateAndBuildResult,
        'Multiple validation errors occurred while upserting complete view',
      );
    }

    if (isDefined(contract)) {
      if (isCreatingView) {
        await this.viewService.saveContractOfCreatedView({
          viewId,
          contract,
          workspaceId,
          userWorkspaceId,
        });
      } else if (previousVisibility === ViewVisibility.WORKSPACE) {
        await this.viewContractService.validateAndUpsert(viewId, contract, {
          workspaceId,
          userWorkspaceId,
        });
      } else {
        // LEAN-DEBT: if storing the contract fails here, only the visibility
        // goes back; the view keeps its other edits. Upgrade path: let the
        // workspace migration runner share its transaction.
        await this.viewService.saveContractOfPublishedView({
          viewId,
          contract,
          workspaceId,
          userWorkspaceId,
          previousVisibility,
        });
      }
    }

    const view = await this.viewService.findByIdWithRelations(
      viewId,
      workspaceId,
    );

    if (!isDefined(view)) {
      throw new ViewException(
        t`View not found after upsert`,
        ViewExceptionCode.INTERNAL_SERVER_ERROR,
      );
    }

    return view;
  }

  private buildCreateViewRootOperationsOrThrow({
    objectMetadataId,
    name,
    icon,
    type,
    visibility,
    mainGroupByFieldMetadataId,
    kanbanAggregateOperation,
    kanbanAggregateOperationFieldMetadataId,
    calendarLayout,
    calendarFieldMetadataId,
    calendarEndFieldMetadataId,
    userWorkspaceId,
    flatApplication,
    flatFieldMetadataMaps,
    flatObjectMetadataMaps,
  }: {
    objectMetadataId?: string;
    name?: string;
    icon?: string;
    type?: ViewType;
    visibility?: ViewVisibility;
    mainGroupByFieldMetadataId?: string;
    kanbanAggregateOperation?: AggregateOperations;
    kanbanAggregateOperationFieldMetadataId?: string;
    calendarLayout?: ViewCalendarLayout;
    calendarFieldMetadataId?: string;
    calendarEndFieldMetadataId?: string;
    userWorkspaceId?: string;
    flatApplication: FlatApplication;
    flatFieldMetadataMaps: AllFlatEntityMaps['flatFieldMetadataMaps'];
    flatObjectMetadataMaps: AllFlatEntityMaps['flatObjectMetadataMaps'];
  }): ViewUpsertRootOperations {
    if (!isDefined(objectMetadataId)) {
      throw new ViewException(
        t`ObjectMetadataId is required when creating a view`,
        ViewExceptionCode.INVALID_VIEW_DATA,
      );
    }

    const { flatViewToCreate, flatViewGroupsToCreate } =
      fromCreateViewInputToFlatViewToCreate({
        createViewInput: {
          name: name ?? 'Untitled view',
          objectMetadataId,
          icon: icon ?? 'IconList',
          type: type ?? ViewType.TABLE,
          visibility: visibility ?? ViewVisibility.WORKSPACE,
          mainGroupByFieldMetadataId,
          kanbanAggregateOperation,
          kanbanAggregateOperationFieldMetadataId,
          calendarLayout,
          calendarFieldMetadataId,
          calendarEndFieldMetadataId,
        },
        createdByUserWorkspaceId: userWorkspaceId,
        flatApplication,
        flatFieldMetadataMaps,
        flatObjectMetadataMaps,
      });

    return {
      viewId: flatViewToCreate.id,
      viewUniversalIdentifier: flatViewToCreate.universalIdentifier,
      view: {
        flatEntityToCreate: [flatViewToCreate],
        flatEntityToDelete: [],
        flatEntityToUpdate: [],
      },
      ...(flatViewGroupsToCreate.length > 0
        ? {
            viewGroup: {
              flatEntityToCreate: flatViewGroupsToCreate,
              flatEntityToDelete: [],
              flatEntityToUpdate: [],
            },
          }
        : {}),
    };
  }

  private buildUpdateViewRootOperationsOrThrow({
    updateViewInput,
    userWorkspaceId,
    applicationUniversalIdentifier,
    flatViewMaps,
    flatViewGroupMaps,
    flatFieldMetadataMaps,
  }: {
    updateViewInput: UpdateViewInput;
    userWorkspaceId?: string;
    applicationUniversalIdentifier: string;
    flatViewMaps: AllFlatEntityMaps['flatViewMaps'];
    flatViewGroupMaps: AllFlatEntityMaps['flatViewGroupMaps'];
    flatFieldMetadataMaps: AllFlatEntityMaps['flatFieldMetadataMaps'];
  }): ViewUpsertRootOperations {
    const { flatViewToUpdate, flatViewGroupsToDelete, flatViewGroupsToCreate } =
      fromUpdateViewInputToFlatViewToUpdateOrThrow({
        updateViewInput,
        flatViewMaps,
        flatViewGroupMaps,
        flatFieldMetadataMaps,
        userWorkspaceId,
        callerApplicationUniversalIdentifier: applicationUniversalIdentifier,
        workspaceCustomApplicationUniversalIdentifier:
          applicationUniversalIdentifier,
      });

    return {
      viewId: updateViewInput.id,
      view: {
        flatEntityToCreate: [],
        flatEntityToDelete: [],
        flatEntityToUpdate: [flatViewToUpdate],
      },
      ...(flatViewGroupsToCreate.length > 0 || flatViewGroupsToDelete.length > 0
        ? {
            viewGroup: {
              flatEntityToCreate: flatViewGroupsToCreate,
              flatEntityToDelete: flatViewGroupsToDelete,
              flatEntityToUpdate: [],
            },
          }
        : {}),
    };
  }
}
