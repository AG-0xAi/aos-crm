import { gql } from '@apollo/client';

export const VIEW_CONTRACT_MISSING_TRIGGERS = gql`
  query ViewContractMissingTriggers($events: [ViewContractEventInput!]!) {
    viewContractMissingTriggers(events: $events)
  }
`;
