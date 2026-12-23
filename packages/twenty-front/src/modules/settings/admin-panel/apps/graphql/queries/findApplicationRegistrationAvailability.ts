import { gql } from '@apollo/client';

export const FIND_APPLICATION_REGISTRATION_AVAILABILITY = gql`
  query FindApplicationRegistrationAvailability(
    $applicationRegistrationId: UUID!
  ) {
    findApplicationRegistrationAvailability(
      applicationRegistrationId: $applicationRegistrationId
    ) {
      applicationRegistrationId
      availability
    }
  }
`;
