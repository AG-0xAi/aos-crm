import { isNonEmptyString } from '@sniptt/guards';
import { isDefined, isNonEmptyArray } from 'twenty-shared/utils';

import { type ViewContractInput } from 'src/engine/metadata-modules/view/types/view-contract-input.type';

export const findMissingViewContractItems = (
  contract: Partial<ViewContractInput>,
): string[] => {
  const isPresentByItem = {
    purpose: isNonEmptyString(contract.purpose?.trim()),
    universe: isDefined(contract.universe),
    fieldSources: isNonEmptyArray(contract.fieldSources),
    events: isDefined(contract.events),
    responsible: isDefined(contract.responsible),
    ownerWorkspaceMemberId: isDefined(contract.ownerWorkspaceMemberId),
  };

  return Object.entries(isPresentByItem)
    .filter(([, isPresent]) => !isPresent)
    .map(([item]) => item);
};
