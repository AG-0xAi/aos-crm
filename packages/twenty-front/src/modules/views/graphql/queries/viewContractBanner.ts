import { gql } from '@apollo/client';

export const VIEW_CONTRACT_BANNER = gql`
  query ViewContractBanner($viewId: UUID!) {
    viewContractBanner(viewId: $viewId) {
      status
      daysWithoutDataChanges
      missingEventNames
      ownerName
      isOwnedByCurrentMember
      statusKey
    }
  }
`;
