import { t } from '@lingui/core/macro';
import { ApplicationRegistrationAvailability } from '~/generated-admin/graphql';

export const getApplicationRegistrationAvailabilityLabel = (
  availability: ApplicationRegistrationAvailability,
) => {
  switch (availability) {
    case ApplicationRegistrationAvailability.ALL:
      return t`All clients`;
    case ApplicationRegistrationAvailability.GRANTED:
      return t`Only enabled clients`;
    case ApplicationRegistrationAvailability.NONE:
      return t`Nobody`;
  }
};
