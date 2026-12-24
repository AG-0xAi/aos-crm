import { VIEW_CONTRACT_FRAGMENT } from '@/views/graphql/fragments/viewContractFragment';
import { gql } from '@apollo/client';

export const SET_VIEW_CONTRACT = gql`
  ${VIEW_CONTRACT_FRAGMENT}
  mutation SetViewContract(
    $viewId: UUID!
    $contract: ViewContractInput!
    $shouldPublish: Boolean!
  ) {
    setViewContract(
      viewId: $viewId
      contract: $contract
      shouldPublish: $shouldPublish
    ) {
      contract {
        ...ViewContractFragment
      }
      missingTriggers
    }
  }
`;
