import { gql } from '@apollo/client';

export const GRANT_APPLICATION_REGISTRATION_TO_WORKSPACE = gql`
  mutation GrantApplicationRegistrationToWorkspace(
    $applicationRegistrationId: UUID!
    $workspaceId: UUID!
  ) {
    grantApplicationRegistrationToWorkspace(
      applicationRegistrationId: $applicationRegistrationId
      workspaceId: $workspaceId
    ) {
      id
      workspaceId
    }
  }
`;
