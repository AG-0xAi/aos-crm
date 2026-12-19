import { Field, ObjectType } from '@nestjs/graphql';

import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';

@ObjectType('ApplicationRegistrationGrant')
export class ApplicationRegistrationGrantDTO {
  @Field(() => UUIDScalarType)
  id: string;

  @Field(() => UUIDScalarType)
  applicationRegistrationId: string;

  @Field(() => UUIDScalarType)
  workspaceId: string;

  @Field(() => String, { nullable: true })
  workspaceName: string | null;

  @Field(() => String)
  workspaceSubdomain: string;

  @Field(() => UUIDScalarType, { nullable: true })
  grantedByUserId: string | null;

  @Field()
  createdAt: Date;
}
