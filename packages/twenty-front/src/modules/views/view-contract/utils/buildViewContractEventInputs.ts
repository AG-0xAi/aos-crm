import { VIEW_CONTRACT_INTEGRATION_RESPONSIBLE_KEY } from '@/views/view-contract/constants/ViewContractIntegrationResponsibleKey';
import { type ViewContractEventDraft } from '@/views/view-contract/types/ViewContractDraft';
import { parseViewContractResponsibleKey } from '@/views/view-contract/utils/parseViewContractResponsibleKey';
import { isDefined } from 'twenty-shared/utils';
import {
  type ViewContractEventInput,
  type ViewContractResponsibleInput,
  ViewContractResponsibleType,
} from '~/generated-metadata/graphql';

const buildResponsible = ({
  responsibleKey,
  integrationName,
}: ViewContractEventDraft): ViewContractResponsibleInput | undefined => {
  if (!isDefined(responsibleKey)) {
    return undefined;
  }

  return responsibleKey === VIEW_CONTRACT_INTEGRATION_RESPONSIBLE_KEY
    ? {
        type: ViewContractResponsibleType.INTEGRATION,
        reference: integrationName.trim(),
      }
    : parseViewContractResponsibleKey(responsibleKey);
};

export const buildViewContractEventInputs = (
  events: ViewContractEventDraft[],
): ViewContractEventInput[] =>
  events.map((event) => ({
    eventName: event.eventName.trim(),
    fieldNames: event.fieldNames,
    responsible: buildResponsible(event),
  }));
