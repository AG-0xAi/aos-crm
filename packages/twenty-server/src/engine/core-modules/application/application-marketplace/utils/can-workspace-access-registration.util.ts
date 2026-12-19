import { type ApplicationRegistrationEntity } from 'src/engine/core-modules/application/application-registration/application-registration.entity';
import { ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';

// The one rule behind catalog, detail, every install path and the MCP
// templates. An absent workspaceId is the public (unauthenticated) caller:
// it only sees ALL. A registration with no access row (availability
// undefined) is ALL when listed and NONE when not. An NPM registration additionally needs the operator to
// have listed it, unless the workspace holds a grant for it.
export const canWorkspaceAccessRegistration = ({
  registration,
  availability: accessRowAvailability,
  workspaceId,
  grantedWorkspaceIds = [],
  isInstalled = false,
}: {
  registration: Pick<ApplicationRegistrationEntity, 'sourceType' | 'isListed'>;
  availability?: ApplicationRegistrationAvailability;
  workspaceId?: string;
  grantedWorkspaceIds?: string[];
  isInstalled?: boolean;
}): boolean => {
  const availability =
    accessRowAvailability ??
    (registration.isListed
      ? ApplicationRegistrationAvailability.ALL
      : ApplicationRegistrationAvailability.NONE);

  if (workspaceId !== undefined && isInstalled) {
    return true;
  }

  const isGranted =
    workspaceId !== undefined &&
    availability === ApplicationRegistrationAvailability.GRANTED &&
    grantedWorkspaceIds.includes(workspaceId);

  if (
    registration.sourceType === ApplicationRegistrationSourceType.NPM &&
    !registration.isListed &&
    !isGranted
  ) {
    return false;
  }

  return availability === ApplicationRegistrationAvailability.ALL || isGranted;
};
