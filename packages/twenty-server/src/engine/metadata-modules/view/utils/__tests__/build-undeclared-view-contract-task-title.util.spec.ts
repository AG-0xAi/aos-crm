import { buildUndeclaredViewContractTaskTitle } from 'src/engine/metadata-modules/view/utils/build-undeclared-view-contract-task-title.util';

describe('buildUndeclaredViewContractTaskTitle', () => {
  it.each([
    [
      true,
      'Esta vista no tiene contrato: decláralo o se archivará («Pipeline»)',
    ],
    [false, 'Esta vista no tiene contrato: decláralo («Pipeline»)'],
  ])(
    'should mention archiving only when it is on: %s',
    (isArchivingEnabled, title) => {
      expect(
        buildUndeclaredViewContractTaskTitle({
          viewName: 'Pipeline',
          isArchivingEnabled,
        }),
      ).toBe(title);
    },
  );
});
