import { VIEW_CONTRACT_INTEGRATION_RESPONSIBLE_KEY } from '@/views/view-contract/constants/ViewContractIntegrationResponsibleKey';
import { type ViewContractResponsibleOption } from '@/views/view-contract/types/ViewContractResponsibleOption';
import {
  type ViewContractResponsible,
  ViewContractResponsibleType,
} from '~/generated-metadata/graphql';

// Contracts written from the chat may name the responsible instead of using
// its id, so a known name is turned into the id of its option
export const getViewContractResponsibleKey = (
  { type, reference }: Pick<ViewContractResponsible, 'type' | 'reference'>,
  options: ViewContractResponsibleOption[],
): string => {
  if (type === ViewContractResponsibleType.INTEGRATION) {
    return VIEW_CONTRACT_INTEGRATION_RESPONSIBLE_KEY;
  }

  const option = options.find(
    ({ type: optionType, id, name, label }) =>
      optionType === type && [id, name, label].includes(reference),
  );

  return `${type}:${option?.id ?? reference}`;
};
