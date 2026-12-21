import { isDefined } from 'twenty-shared/utils';

import { type BettyTemplate } from 'src/engine/api/mcp/constants/betty-template-catalog.constant';
import { canWorkspaceAccessRegistration } from 'src/engine/core-modules/application/application-marketplace/utils/can-workspace-access-registration.util';
import { type ApplicationLookupService } from 'src/engine/core-modules/application/application-lookup/application-lookup.service';
import { type ApplicationRegistrationLookupService } from 'src/engine/core-modules/application/application-registration/application-registration-lookup/application-registration-lookup.service';

export type BettyTemplateState = {
  registrationId: string | null;
  isRegistered: boolean;
  isInstalled: boolean;
};

// A template the workspace may not access is reported as not registered, so
// no tool offers or installs it. An application row without a version is a half-finished install, so it
// does not count as installed (the install service sets the version last).
export const getBettyTemplateState = async ({
  template,
  workspaceId,
  applicationRegistrationLookupService,
  applicationLookupService,
}: {
  template: BettyTemplate;
  workspaceId: string;
  applicationRegistrationLookupService: ApplicationRegistrationLookupService;
  applicationLookupService: ApplicationLookupService;
}): Promise<BettyTemplateState> => {
  const registration =
    await applicationRegistrationLookupService.findOneByUniversalIdentifierGlobal(
      template.applicationUniversalIdentifier,
    );

  if (!isDefined(registration)) {
    return { registrationId: null, isRegistered: false, isInstalled: false };
  }

  const [application, grantedRegistrationIds, availabilityByRegistrationId] =
    await Promise.all([
      applicationLookupService.findByUniversalIdentifier({
        universalIdentifier: template.applicationUniversalIdentifier,
        workspaceId,
      }),
      applicationRegistrationLookupService.findGrantedRegistrationIds({
        workspaceId,
        applicationRegistrationIds: [registration.id],
      }),
      applicationRegistrationLookupService.findAvailabilityByRegistrationIds([
        registration.id,
      ]),
    ]);

  const isAccessible = canWorkspaceAccessRegistration({
    registration,
    availability: availabilityByRegistrationId.get(registration.id),
    workspaceId,
    grantedWorkspaceIds: grantedRegistrationIds.has(registration.id)
      ? [workspaceId]
      : [],
    isInstalled: isDefined(application?.version),
  });

  if (!isAccessible) {
    return { registrationId: null, isRegistered: false, isInstalled: false };
  }

  return {
    registrationId: registration.id,
    isRegistered: true,
    isInstalled: isDefined(application?.version),
  };
};
