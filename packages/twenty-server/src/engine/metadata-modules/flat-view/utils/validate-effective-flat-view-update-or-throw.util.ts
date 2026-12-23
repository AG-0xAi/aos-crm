import { isDefined } from 'twenty-shared/utils';

import { type FlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-maps.type';
import { resolveEntityRelationUniversalIdentifiers } from 'src/engine/metadata-modules/flat-entity/utils/resolve-entity-relation-universal-identifiers.util';
import { type FlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/flat-field-metadata.type';
import { type FlatView } from 'src/engine/metadata-modules/flat-view/types/flat-view.type';
import {
  ViewException,
  ViewExceptionCode,
} from 'src/engine/metadata-modules/view/exceptions/view.exception';
import { validateFlatViewUpdate } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-builder/validators/utils/validate-flat-view-update.util';

// The migration builder validates the raw columns only, which an override leaves
// untouched, so overridden views are validated here on their effective values
export const validateEffectiveFlatViewUpdateOrThrow = ({
  fromFlatView,
  toFlatView,
  flatFieldMetadataMaps,
}: {
  fromFlatView: FlatView;
  toFlatView: FlatView;
  flatFieldMetadataMaps: FlatEntityMaps<FlatFieldMetadata>;
}) => {
  // A deleted field can linger in the existing view's overrides; treat it as
  // unset here so a write that replaces it is validated instead of failing
  const existingFieldIdOrNull = (fieldMetadataId?: string | null) =>
    isDefined(fieldMetadataId) &&
    isDefined(flatFieldMetadataMaps.universalIdentifierById[fieldMetadataId])
      ? fieldMetadataId
      : null;

  const toUniversal = (flatView: FlatView) => ({
    ...flatView,
    ...resolveEntityRelationUniversalIdentifiers({
      metadataName: 'view',
      foreignKeyValues: {
        kanbanAggregateOperationFieldMetadataId: existingFieldIdOrNull(
          flatView.kanbanAggregateOperationFieldMetadataId,
        ),
        calendarFieldMetadataId: existingFieldIdOrNull(
          flatView.calendarFieldMetadataId,
        ),
        calendarEndFieldMetadataId: existingFieldIdOrNull(
          flatView.calendarEndFieldMetadataId,
        ),
        mainGroupByFieldMetadataId: existingFieldIdOrNull(
          flatView.mainGroupByFieldMetadataId,
        ),
      },
      flatEntityMaps: { flatFieldMetadataMaps },
    }),
  });

  const { errors } = validateFlatViewUpdate({
    universalIdentifier: fromFlatView.universalIdentifier,
    flatEntityUpdate: toUniversal(toFlatView),
    optimisticFlatEntityMapsAndRelatedFlatEntityMaps: {
      flatViewMaps: {
        byUniversalIdentifier: {
          [fromFlatView.universalIdentifier]: toUniversal(fromFlatView),
        },
      },
      flatFieldMetadataMaps,
    },
  } as unknown as Parameters<typeof validateFlatViewUpdate>[0]);

  if (errors.length > 0) {
    throw new ViewException(
      errors
        .map(({ message }) => message)
        .filter(isDefined)
        .join(', '),
      ViewExceptionCode.INVALID_VIEW_DATA,
    );
  }
};
