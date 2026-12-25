import { VIEW_CONTRACT_INTEGRATION_RESPONSIBLE_KEY } from '@/views/view-contract/constants/ViewContractIntegrationResponsibleKey';
import { type ViewContractEventDraft } from '@/views/view-contract/types/ViewContractDraft';
import { isNonEmptyString } from '@sniptt/guards';

export const isViewContractEventComplete = ({
  eventName,
  fieldNames,
  responsibleKey,
  integrationName,
}: ViewContractEventDraft): boolean =>
  isNonEmptyString(eventName.trim()) &&
  fieldNames.length > 0 &&
  (responsibleKey !== VIEW_CONTRACT_INTEGRATION_RESPONSIBLE_KEY ||
    isNonEmptyString(integrationName.trim()));
