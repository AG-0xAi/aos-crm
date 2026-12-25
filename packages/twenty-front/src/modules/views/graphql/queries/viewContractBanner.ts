import { gql } from '@apollo/client';

export const VIEW_CONTRACT_BANNER = gql`
  query ViewContractBanner($viewId: UUID!) {
    viewContract(viewId: $viewId) {
      viewId
      status
      statusChangedAt
      events {
        eventName
        fieldNames
        responsible {
          type
          reference
        }
      }
      ownerWorkspaceMemberId
      lastDataChangeAt
    }
  }
`;
