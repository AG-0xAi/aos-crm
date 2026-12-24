import {
  type EnumFieldMetadataType,
  FieldMetadataType,
} from 'twenty-shared/types';

import { type FlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/flat-field-metadata.type';
import { compareTwoFlatFieldMetadataEnumOptions } from 'src/engine/metadata-modules/flat-field-metadata/utils/compare-two-flat-field-metadata-enum-options.util';

export type SelectFieldSnapshot = Pick<
  FlatFieldMetadata,
  'id' | 'name' | 'type' | 'objectMetadataId' | 'options'
>;

type SelectOptions = NonNullable<
  FlatFieldMetadata<EnumFieldMetadataType>['options']
>;

const describeOption = ({ label, value }: SelectOptions[number]): string =>
  `«${label}» (${value})`;

// Null when no option was removed or had its value renamed
export const buildSelectOptionsWarning = ({
  before,
  after,
}: {
  before: SelectFieldSnapshot;
  after: SelectFieldSnapshot;
}): string | null => {
  if (
    before.type !== FieldMetadataType.SELECT &&
    before.type !== FieldMetadataType.MULTI_SELECT
  ) {
    return null;
  }

  const toOptions = (after.options ?? []) as SelectOptions;
  const { deleted, updated } = compareTwoFlatFieldMetadataEnumOptions({
    compareLabel: false,
    fromOptions: (before.options ?? []) as SelectOptions,
    toOptions,
  });
  // A client that sends its options without ids replaces them all
  const removed = deleted.filter(
    ({ value }) => !toOptions.some((option) => option.value === value),
  );

  if (removed.length === 0 && updated.length === 0) {
    return null;
  }

  return [
    `Han cambiado las opciones del campo ${after.name}.`,
    ...(removed.length > 0
      ? [`Eliminadas: ${removed.map(describeOption).join(', ')}.`]
      : []),
    ...(updated.length > 0
      ? [
          `Renombradas: ${updated
            .map(
              ({ from, to }) =>
                `${describeOption(from)} a ${describeOption(to)}`,
            )
            .join(', ')}.`,
        ]
      : []),
  ].join(' ');
};
