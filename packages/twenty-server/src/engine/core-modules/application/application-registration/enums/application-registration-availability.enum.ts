import { registerEnumType } from '@nestjs/graphql';

export enum ApplicationRegistrationAvailability {
  ALL = 'ALL',
  GRANTED = 'GRANTED',
  NONE = 'NONE',
}

registerEnumType(ApplicationRegistrationAvailability, {
  name: 'ApplicationRegistrationAvailability',
});
