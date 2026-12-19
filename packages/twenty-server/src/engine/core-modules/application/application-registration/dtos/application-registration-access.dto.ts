import { Field, ObjectType } from '@nestjs/graphql';

import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';
import { ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';

@ObjectType('ApplicationRegistrationAccess')
export class ApplicationRegistrationAccessDTO {
  @Field(() => UUIDScalarType)
  applicationRegistrationId: string;

  @Field(() => ApplicationRegistrationAvailability)
  availability: ApplicationRegistrationAvailability;

  @Field(() => UUIDScalarType, { nullable: true })
  updatedByUserId: string | null;
}
