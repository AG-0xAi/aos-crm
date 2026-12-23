import { resolveEntityRelationUniversalIdentifiers } from 'src/engine/metadata-modules/flat-entity/utils/resolve-entity-relation-universal-identifiers.util';
import { validateEffectiveFlatViewUpdateOrThrow } from 'src/engine/metadata-modules/flat-view/utils/validate-effective-flat-view-update-or-throw.util';
import { validateFlatViewUpdate } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-builder/validators/utils/validate-flat-view-update.util';

jest.mock(
  'src/engine/metadata-modules/flat-entity/utils/resolve-entity-relation-universal-identifiers.util',
  () => ({
    resolveEntityRelationUniversalIdentifiers: jest.fn(() => ({})),
  }),
);

jest.mock(
  'src/engine/workspace-manager/workspace-migration/workspace-migration-builder/validators/utils/validate-flat-view-update.util',
  () => ({
    validateFlatViewUpdate: jest.fn(() => ({ errors: [] })),
  }),
);

const LIVE_FIELD_ID = 'live-field-id';
const DELETED_FIELD_ID = 'deleted-field-id';

const flatFieldMetadataMaps = {
  universalIdentifierById: { [LIVE_FIELD_ID]: 'live-field-universal-id' },
} as never;

const view = (overrides: Record<string, unknown>) =>
  ({
    universalIdentifier: 'view-universal-id',
    kanbanAggregateOperationFieldMetadataId: null,
    calendarFieldMetadataId: null,
    calendarEndFieldMetadataId: null,
    mainGroupByFieldMetadataId: null,
    ...overrides,
  }) as never;

const resolvedForeignKeys = () =>
  jest
    .mocked(resolveEntityRelationUniversalIdentifiers)
    .mock.calls.map(
      ([{ foreignKeyValues }]) =>
        foreignKeyValues as Record<string, string | null | undefined>,
    );

describe('validateEffectiveFlatViewUpdateOrThrow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('treats a field id that no longer exists as unset, so a stale view can be regrouped', () => {
    validateEffectiveFlatViewUpdateOrThrow({
      fromFlatView: view({
        mainGroupByFieldMetadataId: DELETED_FIELD_ID,
        calendarFieldMetadataId: DELETED_FIELD_ID,
      }),
      toFlatView: view({
        mainGroupByFieldMetadataId: LIVE_FIELD_ID,
        calendarFieldMetadataId: DELETED_FIELD_ID,
      }),
      flatFieldMetadataMaps,
    });

    const [fromKeys, toKeys] = resolvedForeignKeys().reverse();

    expect(fromKeys).toMatchObject({
      mainGroupByFieldMetadataId: null,
      calendarFieldMetadataId: null,
    });
    expect(toKeys).toMatchObject({
      mainGroupByFieldMetadataId: LIVE_FIELD_ID,
      calendarFieldMetadataId: null,
    });
  });

  it('keeps field ids that exist', () => {
    validateEffectiveFlatViewUpdateOrThrow({
      fromFlatView: view({
        kanbanAggregateOperationFieldMetadataId: LIVE_FIELD_ID,
      }),
      toFlatView: view({
        kanbanAggregateOperationFieldMetadataId: LIVE_FIELD_ID,
      }),
      flatFieldMetadataMaps,
    });

    for (const keys of resolvedForeignKeys()) {
      expect(keys.kanbanAggregateOperationFieldMetadataId).toBe(LIVE_FIELD_ID);
    }
  });

  it('throws with the validator messages when the effective update is invalid', () => {
    jest.mocked(validateFlatViewUpdate).mockReturnValueOnce({
      errors: [{ message: 'A kanban view needs a group-by field' }],
    } as never);

    expect(() =>
      validateEffectiveFlatViewUpdateOrThrow({
        fromFlatView: view({}),
        toFlatView: view({}),
        flatFieldMetadataMaps,
      }),
    ).toThrow('A kanban view needs a group-by field');
  });
});
