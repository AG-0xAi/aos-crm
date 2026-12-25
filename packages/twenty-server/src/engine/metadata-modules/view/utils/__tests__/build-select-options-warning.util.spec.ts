import { FieldMetadataType } from 'twenty-shared/types';

import {
  buildSelectOptionsWarning,
  type SelectFieldSnapshot,
} from 'src/engine/metadata-modules/view/utils/build-select-options-warning.util';

const buildField = (
  options: { id: string; value: string; label?: string }[],
  type = FieldMetadataType.SELECT,
) =>
  ({
    id: 'stage-id',
    name: 'stage',
    objectMetadataId: 'opportunity-id',
    type,
    options: options.map((option) => ({ label: option.value, ...option })),
  }) as SelectFieldSnapshot;

describe('buildSelectOptionsWarning', () => {
  const before = [
    { id: '1', value: 'NEW' },
    { id: '2', value: 'WON' },
  ];

  it.each([
    { title: 'an added option', after: [...before, { id: '3', value: 'X' }] },
    { title: 'a new label', after: [{ ...before[0], label: 'x' }, before[1]] },
    {
      title: 'the same values with other ids',
      after: before.map(({ value }) => ({ id: `new-${value}`, value })),
    },
  ])('ignores $title', ({ after }) => {
    expect(
      buildSelectOptionsWarning({
        before: buildField(before),
        after: buildField(after),
      }),
    ).toBeNull();
  });

  it('ignores fields that are not a select', () => {
    expect(
      buildSelectOptionsWarning({
        before: buildField(before, FieldMetadataType.RATING),
        after: buildField([], FieldMetadataType.RATING),
      }),
    ).toBeNull();
  });

  it('names the field and the options removed and renamed', () => {
    expect(
      buildSelectOptionsWarning({
        before: buildField(before, FieldMetadataType.MULTI_SELECT),
        after: buildField(
          [{ id: '2', value: 'CLOSED' }],
          FieldMetadataType.MULTI_SELECT,
        ),
      }),
    ).toBe(
      'Han cambiado las opciones del campo stage. Eliminadas: «NEW» (NEW). Renombradas: «WON» (WON) a «CLOSED» (CLOSED).',
    );
  });
});
