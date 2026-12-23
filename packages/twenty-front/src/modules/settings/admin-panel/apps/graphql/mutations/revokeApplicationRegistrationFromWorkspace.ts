import { gql } from '@apollo/client';

export const REVOKE_APPLICATION_REGISTRATION_FROM_WORKSPACE = gql`
  mutation RevokeApplicationRegistrationFromWorkspace(
    $applicationRegistrationId: UUID!
    $workspaceId: UUID!
  ) {
    revokeApplicationRegistrationFromWorkspace(
      applicationRegistrationId: $applicationRegistrationId
      workspaceId: $workspaceId
    )
  }
`;
