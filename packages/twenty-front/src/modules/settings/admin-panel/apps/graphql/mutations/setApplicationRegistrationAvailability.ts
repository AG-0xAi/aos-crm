import { gql } from '@apollo/client';

export const SET_APPLICATION_REGISTRATION_AVAILABILITY = gql`
  mutation SetApplicationRegistrationAvailability(
    $applicationRegistrationId: UUID!
    $availability: ApplicationRegistrationAvailability!
  ) {
    setApplicationRegistrationAvailability(
      applicationRegistrationId: $applicationRegistrationId
      availability: $availability
    ) {
      applicationRegistrationId
      availability
    }
  }
`;
