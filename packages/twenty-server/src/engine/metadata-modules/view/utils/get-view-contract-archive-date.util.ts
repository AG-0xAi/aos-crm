import { isDefined } from 'twenty-shared/utils';

import { ViewContractStatus } from 'src/engine/metadata-modules/view/enums/view-contract-status.enum';
import { type ViewContractRow } from 'src/engine/metadata-modules/view/types/view-contract-row.type';

const DAY_IN_MS = 24 * 60 * 60 * 1000;

export const addDaysToUtcDate = (date: Date, days: number): string =>
  new Date(date.getTime() + days * DAY_IN_MS).toISOString().slice(0, 10);

// The day of expiresOn itself still counts as valid
export const isViewContractExpired = (
  expiresOn: string | null | undefined,
  now: Date,
): boolean => isDefined(expiresOn) && expiresOn < addDaysToUtcDate(now, 0);

// The first UTC day on which the contract has been INCOMPLETE for more than the
// given days, whatever the time of the job. 0 days disables archiving.
export const getViewContractArchiveDate = ({
  contract: { status, statusChangedAt },
  archiveAfterDays,
}: {
  contract: Pick<ViewContractRow, 'status' | 'statusChangedAt'>;
  archiveAfterDays: number;
}): string | null =>
  status === ViewContractStatus.INCOMPLETE &&
  isDefined(statusChangedAt) &&
  archiveAfterDays > 0
    ? addDaysToUtcDate(statusChangedAt, archiveAfterDays + 1)
    : null;
