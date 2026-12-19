import { type ApplicationRegistrationEntity } from 'src/engine/core-modules/application/application-registration/application-registration.entity';
import { ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';

// The one rule behind catalog, detail, every install path and the MCP
// templates. An absent workspaceId is the public (unauthenticated) caller:
// it only sees ALL. An NPM registration additionally needs the operator to
// have listed it, unless the workspace holds a grant for it.
export const canWorkspaceAccessRegistration = ({
  registration,
  workspaceId,
  grantedWorkspaceIds = [],
  isInstalled = false,
}: {
  registration: Pick<
    ApplicationRegistrationEntity,
    'sourceType' | 'isListed' | 'availability'
  >;
  workspaceId?: string;
  grantedWorkspaceIds?: string[];
  isInstalled?: boolean;
}): boolean => {
  if (workspaceId !== undefined && isInstalled) {
    return true;
  }

  const isGranted =
    workspaceId !== undefined &&
    registration.availability === ApplicationRegistrationAvailability.GRANTED &&
    grantedWorkspaceIds.includes(workspaceId);

  if (
    registration.sourceType === ApplicationRegistrationSourceType.NPM &&
    !registration.isListed &&
    !isGranted
  ) {
    return false;
  }

  return (
    registration.availability === ApplicationRegistrationAvailability.ALL ||
    isGranted
  );
};
