import { gql } from 'graphql-tag';
import { findApplicationRegistrationByUniversalIdentifier } from 'test/integration/metadata/suites/application/utils/find-application-registration-by-universal-identifier.util';
import { makeAdminPanelApiRequest } from 'test/integration/twenty-config/utils/make-admin-panel-api-request.util';

import { ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';
import { SEED_APPLE_WORKSPACE_ID } from 'src/engine/workspace-manager/dev-seeder/core/constants/seeder-workspaces.constant';

const setAvailabilityMutation = gql`
  mutation SetAvailability(
    $applicationRegistrationId: UUID!
    $availability: ApplicationRegistrationAvailability!
  ) {
    setApplicationRegistrationAvailability(
      applicationRegistrationId: $applicationRegistrationId
      availability: $availability
    ) {
      availability
    }
  }
`;

const grantMutation = gql`
  mutation Grant($applicationRegistrationId: UUID!, $workspaceId: UUID!) {
    grantApplicationRegistrationToWorkspace(
      applicationRegistrationId: $applicationRegistrationId
      workspaceId: $workspaceId
    ) {
      workspaceId
    }
  }
`;

// An upload starts at NONE (CRM-065 R3). This does what the server admin
// does to let a workspace install it: GRANTED plus a grant, through the
// admin mutations.
export const grantWorkspaceAccessToRegistration = async ({
  universalIdentifier,
  workspaceId = SEED_APPLE_WORKSPACE_ID,
}: {
  universalIdentifier: string;
  workspaceId?: string;
}): Promise<void> => {
  const registration = await findApplicationRegistrationByUniversalIdentifier({
    universalIdentifier,
  });

  if (registration === null) {
    throw new Error(`No registration for ${universalIdentifier}`);
  }

  const applicationRegistrationId = registration.id;

  const availability = await makeAdminPanelApiRequest({
    query: setAvailabilityMutation,
    variables: {
      applicationRegistrationId,
      availability: ApplicationRegistrationAvailability.GRANTED,
    },
  });

  const grant = await makeAdminPanelApiRequest({
    query: grantMutation,
    variables: { applicationRegistrationId, workspaceId },
  });

  const errors = availability.body.errors ?? grant.body.errors;

  if (errors !== undefined) {
    throw new Error(`Granting access failed: ${JSON.stringify(errors)}`);
  }
};
