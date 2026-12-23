import {
  AggregateOperations,
  FieldMetadataType,
  ViewType,
  ViewVisibility,
} from 'twenty-shared/types';

import { CompleteViewUpsertService } from 'src/engine/metadata-modules/view/tools/services/complete-view-upsert.service';

const APPLICATION = 'custom-application';

const selectField = (id: string, name: string, values: string[]) => ({
  id,
  name,
  type: FieldMetadataType.SELECT,
  universalIdentifier: `${id}-universal`,
  applicationUniversalIdentifier: APPLICATION,
  isNullable: false,
  options: values.map((value) => ({ value })),
});

const toMaps = (entities: { id: string; universalIdentifier: string }[]) => ({
  byUniversalIdentifier: Object.fromEntries(
    entities.map((entity) => [entity.universalIdentifier, entity]),
  ),
  universalIdentifierById: Object.fromEntries(
    entities.map((entity) => [entity.id, entity.universalIdentifier]),
  ),
  universalIdentifiersByApplicationId: {},
});

const flatView = {
  id: 'view-id',
  universalIdentifier: 'view-universal',
  applicationUniversalIdentifier: APPLICATION,
  name: 'Pipeline',
  type: ViewType.KANBAN,
  visibility: ViewVisibility.WORKSPACE,
  mainGroupByFieldMetadataId: 'priority-id',
  overrides: null,
  isSystemSideEffect: false,
  viewGroupIds: ['group-id'],
};

const buildService = () => {
  const validateBuildAndRunWorkspaceMigration = jest
    .fn()
    .mockResolvedValue({ status: 'success' });

  const service = new CompleteViewUpsertService(
    { findByIdWithRelations: jest.fn().mockResolvedValue(flatView) } as never,
    { validateBuildAndRunWorkspaceMigration } as never,
    {
      getOrRecomputeManyOrAllFlatEntityMaps: jest.fn().mockResolvedValue({
        flatViewMaps: toMaps([flatView]),
        flatViewGroupMaps: toMaps([
          { id: 'group-id', universalIdentifier: 'group-universal' },
        ]),
        flatFieldMetadataMaps: toMaps([
          selectField('priority-id', 'priority', ['HIGH', 'LOW']),
          selectField('stage-id', 'stage', ['NEW', 'WON']),
        ]),
      }),
    } as never,
    {
      findWorkspaceTwentyStandardAndCustomApplicationOrThrow: jest
        .fn()
        .mockResolvedValue({
          workspaceCustomFlatApplication: { universalIdentifier: APPLICATION },
        }),
    } as never,
    { assertViewCanBeSaved: jest.fn() } as never,
  );

  const operations = () =>
    validateBuildAndRunWorkspaceMigration.mock.calls[0][0]
      .allFlatEntityOperationByMetadataName;

  return { service, operations };
};

describe('CompleteViewUpsertService on an existing view', () => {
  const target = { workspaceId: 'workspace-id', existingViewId: 'view-id' };

  it('should forward the group-by field and regenerate the view groups', async () => {
    const { service, operations } = buildService();

    await service.upsertCompleteView({
      ...target,
      mainGroupByFieldMetadataId: 'stage-id',
    });

    expect(operations().view.flatEntityToUpdate[0]).toMatchObject({
      mainGroupByFieldMetadataId: 'stage-id',
      mainGroupByFieldMetadataUniversalIdentifier: 'stage-id-universal',
    });
    expect(
      operations().viewGroup.flatEntityToDelete.map(
        ({ universalIdentifier }: { universalIdentifier: string }) =>
          universalIdentifier,
      ),
    ).toEqual(['group-universal']);
    expect(
      operations().viewGroup.flatEntityToCreate.map(
        ({ fieldValue }: { fieldValue: string }) => fieldValue,
      ),
    ).toEqual(['NEW', 'WON']);
  });

  it.each([
    { visibility: ViewVisibility.UNLISTED },
    { kanbanAggregateOperation: AggregateOperations.COUNT },
    { type: ViewType.TABLE },
  ])('should write %o when it is the only change', async (change) => {
    const { service, operations } = buildService();

    await service.upsertCompleteView({ ...target, ...change });

    expect(operations().view.flatEntityToUpdate[0]).toMatchObject(change);
  });
});
