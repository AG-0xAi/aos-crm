import {
  AggregateOperations,
  FieldMetadataType,
  ViewType,
  ViewVisibility,
} from 'twenty-shared/types';

import { ViewService } from 'src/engine/metadata-modules/view/services/view.service';
import { CompleteViewUpsertService } from 'src/engine/metadata-modules/view/tools/services/complete-view-upsert.service';
import { type ViewContractInput } from 'src/engine/metadata-modules/view/types/view-contract-input.type';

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

describe('CompleteViewUpsertService when the contract cannot be stored', () => {
  const upsertWithFailingContract = async (visibility: ViewVisibility) => {
    let storedView = {
      ...flatView,
      visibility,
      createdByUserWorkspaceId: 'creator-id',
    };
    const migrationService = {
      validateBuildAndRunWorkspaceMigration: jest.fn(
        async ({ allFlatEntityOperationByMetadataName: { view } }) => {
          storedView = view.flatEntityToUpdate[0];

          return { status: 'success' };
        },
      ),
    };
    const cacheService = {
      getOrRecomputeManyOrAllFlatEntityMaps: async () => ({
        flatViewMaps: toMaps([storedView]),
        flatViewGroupMaps: toMaps([]),
        flatFieldMetadataMaps: toMaps([
          selectField('priority-id', 'priority', ['HIGH', 'LOW']),
        ]),
      }),
    };
    const applicationService = {
      findWorkspaceTwentyStandardAndCustomApplicationOrThrow: async () => ({
        workspaceCustomFlatApplication: { universalIdentifier: APPLICATION },
      }),
    };
    const contractService = {
      assertViewCanBeSaved: jest.fn(),
      validateAndUpsert: jest.fn().mockRejectedValue(new Error('no contract')),
    };
    const service = new CompleteViewUpsertService(
      new ViewService(
        {} as never,
        migrationService as never,
        cacheService as never,
        applicationService as never,
        contractService as never,
        { get: () => false } as never,
      ),
      migrationService as never,
      cacheService as never,
      applicationService as never,
      contractService as never,
    );

    await expect(
      service.upsertCompleteView({
        workspaceId: 'workspace-id',
        userWorkspaceId: 'caller-id',
        existingViewId: 'view-id',
        visibility: ViewVisibility.WORKSPACE,
        contract: {} as ViewContractInput,
      }),
    ).rejects.toThrow('no contract');

    return {
      storedView,
      migrationCount:
        migrationService.validateBuildAndRunWorkspaceMigration.mock.calls
          .length,
    };
  };

  it('should leave a view that was being published unlisted, with its creator', async () => {
    expect(
      await upsertWithFailingContract(ViewVisibility.UNLISTED),
    ).toMatchObject({
      storedView: {
        visibility: ViewVisibility.UNLISTED,
        createdByUserWorkspaceId: 'creator-id',
      },
      migrationCount: 2,
    });
  });

  it('should not touch the visibility of a view that was already a team view', async () => {
    expect(
      await upsertWithFailingContract(ViewVisibility.WORKSPACE),
    ).toMatchObject({
      storedView: { visibility: ViewVisibility.WORKSPACE },
      migrationCount: 1,
    });
  });
});
