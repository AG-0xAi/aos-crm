import { type ObjectRecord } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

export const isViewContractTaskOpen = (
  { status, deletedAt }: ObjectRecord,
  finalStatuses: string[],
): boolean =>
  !isDefined(deletedAt) &&
  !(isDefined(status) && finalStatuses.includes(status));
