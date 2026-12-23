import { Injectable } from '@nestjs/common';

import { isDefined } from 'twenty-shared/utils';

import { WorkspaceManyOrAllFlatEntityMapsCacheService } from 'src/engine/metadata-modules/flat-entity/services/workspace-many-or-all-flat-entity-maps-cache.service';
import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { sortViewSortsByCreation } from 'src/engine/metadata-modules/flat-view/utils/sort-view-sorts-by-creation.util';
import {
  ViewException,
  ViewExceptionCode,
} from 'src/engine/metadata-modules/view/exceptions/view.exception';
import { ViewContractService } from 'src/engine/metadata-modules/view/services/view-contract.service';
import { ViewService } from 'src/engine/metadata-modules/view/services/view.service';
import { fromViewContractToToolOutput } from 'src/engine/metadata-modules/view/tools/utils/from-view-contract-to-tool-output.util';

// Shape returned by get_view and by every view write, so callers can compare them
@Injectable()
export class ViewToolConfigurationService {
  constructor(
    private readonly viewService: ViewService,
    private readonly flatEntityMapsCacheService: WorkspaceManyOrAllFlatEntityMapsCacheService,
    private readonly viewContractService: ViewContractService,
  ) {}

  async getViewConfigurationOrThrow({
    viewId,
    workspaceId,
  }: {
    viewId: string;
    workspaceId: string;
  }) {
    const view = await this.viewService.findByIdWithRelations(
      viewId,
      workspaceId,
    );

    if (!isDefined(view)) {
      throw new ViewException(
        `View with id ${viewId} not found`,
        ViewExceptionCode.VIEW_NOT_FOUND,
      );
    }

    const { flatFieldMetadataMaps } =
      await this.flatEntityMapsCacheService.getOrRecomputeManyOrAllFlatEntityMaps(
        { workspaceId, flatMapsKeys: ['flatFieldMetadataMaps'] },
      );

    const contract = await this.viewContractService.findByViewId(viewId, {
      workspaceId,
    });

    const toFieldName = (fieldMetadataId?: string | null) =>
      isDefined(fieldMetadataId)
        ? (findFlatEntityByIdInFlatEntityMaps({
            flatEntityId: fieldMetadataId,
            flatEntityMaps: flatFieldMetadataMaps,
          })?.name ?? null)
        : null;

    return {
      id: view.id,
      name: view.name,
      objectMetadataId: view.objectMetadataId,
      type: view.type,
      icon: view.icon,
      visibility: view.visibility,
      mainGroupByFieldName: toFieldName(view.mainGroupByFieldMetadataId),
      groups: (view.viewGroups ?? [])
        .filter((group) => group.isVisible)
        .sort((a, b) => a.position - b.position)
        .map(({ id, fieldValue, position }) => ({ id, fieldValue, position })),
      kanbanAggregateOperation: view.kanbanAggregateOperation ?? null,
      kanbanAggregateOperationFieldName: toFieldName(
        view.kanbanAggregateOperationFieldMetadataId,
      ),
      calendarLayout: view.calendarLayout ?? null,
      calendarFieldName: toFieldName(view.calendarFieldMetadataId),
      calendarEndFieldName: toFieldName(view.calendarEndFieldMetadataId),
      fields: (view.viewFields ?? [])
        .filter((field) => field.isActive !== false)
        .sort((a, b) => a.position - b.position)
        .map(({ id, fieldMetadataId, position, isVisible, size }) => ({
          id,
          fieldMetadataId,
          fieldName: toFieldName(fieldMetadataId),
          position,
          isVisible,
          size,
        })),
      filters: (view.viewFilters ?? []).map((filter) => ({
        id: filter.id,
        fieldMetadataId: filter.fieldMetadataId,
        fieldName: toFieldName(filter.fieldMetadataId),
        operand: filter.operand,
        value: filter.value,
        subFieldName: filter.subFieldName ?? null,
        viewFilterGroupId: filter.viewFilterGroupId ?? null,
      })),
      filterGroups: (view.viewFilterGroups ?? []).map((group) => ({
        id: group.id,
        parentViewFilterGroupId: group.parentViewFilterGroupId ?? null,
        logicalOperator: group.logicalOperator,
      })),
      sorts: sortViewSortsByCreation(view.viewSorts ?? []).map((sort) => ({
        id: sort.id,
        fieldMetadataId: sort.fieldMetadataId,
        fieldName: toFieldName(sort.fieldMetadataId),
        direction: sort.direction,
      })),
      contract: isDefined(contract)
        ? fromViewContractToToolOutput(contract)
        : null,
    };
  }
}
