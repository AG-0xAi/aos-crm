import { isDefined } from 'twenty-shared/utils';

import { ViewContractArchiveReason } from 'src/engine/metadata-modules/view/enums/view-contract-archive-reason.enum';
import { ViewContractStatus } from 'src/engine/metadata-modules/view/enums/view-contract-status.enum';
import { type ViewContractRow } from 'src/engine/metadata-modules/view/types/view-contract-row.type';
import { isViewContractExpired } from 'src/engine/metadata-modules/view/utils/get-view-contract-archive-date.util';

// The reason is not stored: the contract had expired on the day it was archived,
// or it had been incomplete for too long
export const getViewContractArchiveReason = (
  contract: Pick<
    ViewContractRow,
    'status' | 'statusChangedAt' | 'expiresOn'
  > | null,
): ViewContractArchiveReason | null => {
  if (contract?.status !== ViewContractStatus.ARCHIVED) {
    return null;
  }

  return isDefined(contract.statusChangedAt) &&
    isViewContractExpired(contract.expiresOn, contract.statusChangedAt)
    ? ViewContractArchiveReason.EXPIRED
    : ViewContractArchiveReason.INCOMPLETE;
};
