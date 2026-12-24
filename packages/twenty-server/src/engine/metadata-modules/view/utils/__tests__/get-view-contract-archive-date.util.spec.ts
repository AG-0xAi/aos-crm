import { ViewContractStatus } from 'src/engine/metadata-modules/view/enums/view-contract-status.enum';
import { getViewContractArchiveDate } from 'src/engine/metadata-modules/view/utils/get-view-contract-archive-date.util';

describe('getViewContractArchiveDate', () => {
  const contract = {
    status: ViewContractStatus.INCOMPLETE,
    statusChangedAt: new Date('2026-12-01T23:59:00.000Z'),
  };

  it('is the first day on which more than the given days have passed', () => {
    expect(getViewContractArchiveDate({ contract, archiveAfterDays: 14 })).toBe(
      '2026-12-16',
    );
  });

  it.each([
    { archiveAfterDays: 0 },
    { contract: { ...contract, statusChangedAt: null } },
    { contract: { ...contract, status: ViewContractStatus.STALE } },
  ])('is null for %p', (args) => {
    expect(
      getViewContractArchiveDate({ contract, archiveAfterDays: 14, ...args }),
    ).toBeNull();
  });
});
