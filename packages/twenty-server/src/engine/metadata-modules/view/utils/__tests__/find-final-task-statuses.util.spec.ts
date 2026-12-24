import { findFinalTaskStatuses } from 'src/engine/metadata-modules/view/utils/find-final-task-statuses.util';

const find = (statuses?: string[]) =>
  findFinalTaskStatuses({
    flatObjectMetadataMaps: {
      byUniversalIdentifier: {
        task: { id: 'task-id', nameSingular: 'task' },
      },
    } as never,
    flatFieldMetadataMaps: {
      byUniversalIdentifier: {
        other: {
          objectMetadataId: 'other-id',
          name: 'status',
          options: [{ value: 'OTHER', position: 0 }],
        },
        ...(statuses && {
          status: {
            objectMetadataId: 'task-id',
            name: 'status',
            // Stored in any order, position decides
            options: statuses
              .map((value, position) => ({ value, position }))
              .reverse(),
          },
        }),
      },
    } as never,
  });

describe('findFinalTaskStatuses', () => {
  it.each([
    { statuses: ['TODO', 'IN_PROGRESS', 'DONE'], expected: ['DONE'] },
    {
      statuses: ['TODO', 'DONE', 'CANCELLED'],
      expected: ['DONE', 'CANCELLED'],
    },
    { statuses: ['NEW', 'CLOSED'], expected: ['CLOSED'] },
    { statuses: [], expected: ['DONE'] },
    { statuses: undefined, expected: ['DONE'] },
  ])('should find $expected in $statuses', ({ statuses, expected }) => {
    expect(find(statuses)).toEqual(expected);
  });
});
