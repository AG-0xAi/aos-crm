import { gql } from '@apollo/client';

export const VIEW_CONTRACTS = gql`
  query ViewContracts(
    $status: ViewContractStatusFilter
    $objectMetadataId: UUID
  ) {
    viewContracts(status: $status, objectMetadataId: $objectMetadataId) {
      view {
        id
        name
        type
        objectMetadataId
      }
      contract {
        viewId
        status
        ownerWorkspaceMemberId
        lastDataChangeAt
        lastReviewedAt
      }
    }
  }
`;
