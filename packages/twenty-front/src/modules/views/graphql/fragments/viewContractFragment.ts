import { gql } from '@apollo/client';

export const VIEW_CONTRACT_FRAGMENT = gql`
  fragment ViewContractFragment on ViewContract {
    viewId
    status
    purpose
    universe {
      objectNameSingular
      filterDescription
    }
    fieldSources {
      fieldName
      source
      note
    }
    events {
      eventName
      fieldNames
      responsible {
        type
        reference
      }
    }
    responsible {
      type
      reference
    }
    ownerWorkspaceMemberId
    expectedFreshnessDays
    expiresOn
    lastDataChangeAt
    lastReviewedAt
  }
`;
