import { type ApplicationRegistrationEntity } from 'src/engine/core-modules/application/application-registration/application-registration.entity';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';

// An NPM registration reaches users only when the operator listed it. The
// registry sync never lists on a server with the sync switched off, and the
// upgrade command unlists what it imported before.
export const isRegistrationVisibleToUsers = (
  registration: Pick<ApplicationRegistrationEntity, 'sourceType' | 'isListed'>,
): boolean =>
  registration.isListed ||
  registration.sourceType !== ApplicationRegistrationSourceType.NPM;
