import { gql } from '@apollo/client';

export const FIND_APPLICATION_REGISTRATION_GRANTS = gql`
  query FindApplicationRegistrationGrants($applicationRegistrationId: UUID!) {
    findApplicationRegistrationGrants(
      applicationRegistrationId: $applicationRegistrationId
    ) {
      id
      workspaceId
      workspaceName
      workspaceSubdomain
      grantedByUserId
      createdAt
    }
  }
`;
