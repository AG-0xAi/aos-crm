import { VIEW_CONTRACT_FRAGMENT } from '@/views/graphql/fragments/viewContractFragment';
import { gql } from '@apollo/client';

export const VIEW_CONTRACT_FORM = gql`
  ${VIEW_CONTRACT_FRAGMENT}
  query ViewContractForm($viewId: UUID!) {
    viewContract(viewId: $viewId) {
      ...ViewContractFragment
    }
    viewContractResponsibleOptions {
      type
      id
      workspaceWorkflowId
      name
      label
      hasActiveTrigger
      isSelectable
    }
  }
`;
