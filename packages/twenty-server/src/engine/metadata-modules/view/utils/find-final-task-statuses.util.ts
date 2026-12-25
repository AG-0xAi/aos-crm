import { isDefined, isNonEmptyArray } from 'twenty-shared/utils';

import { type FlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-maps.type';
import { type FlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/flat-field-metadata.type';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';

const DONE_STATUS = 'DONE';

// Select options have no "final" flag, so their order decides: DONE and every
// option after it, or the last option when the workspace has no DONE. The first
// one returned is the status that closes a task.
export const findFinalTaskStatuses = ({
  flatObjectMetadataMaps,
  flatFieldMetadataMaps,
}: {
  flatObjectMetadataMaps: FlatEntityMaps<FlatObjectMetadata>;
  flatFieldMetadataMaps: FlatEntityMaps<FlatFieldMetadata>;
}): string[] => {
  const taskObject = Object.values(
    flatObjectMetadataMaps.byUniversalIdentifier,
  ).find((flatObject) => flatObject?.nameSingular === 'task');
  const statusField = isDefined(taskObject)
    ? Object.values(flatFieldMetadataMaps.byUniversalIdentifier).find(
        (flatField) =>
          flatField?.objectMetadataId === taskObject.id &&
          flatField.name === 'status',
      )
    : undefined;
  const statuses = [...(statusField?.options ?? [])]
    .sort((optionA, optionB) => optionA.position - optionB.position)
    .map(({ value }) => value);

  return isNonEmptyArray(statuses)
    ? statuses.slice(statuses.indexOf(DONE_STATUS))
    : [DONE_STATUS];
};
