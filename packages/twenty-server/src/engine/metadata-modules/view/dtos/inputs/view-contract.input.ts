import { Field, InputType, Int } from '@nestjs/graphql';

import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';
import { ViewContractFieldSource } from 'src/engine/metadata-modules/view/enums/view-contract-field-source.enum';
import { ViewContractResponsibleType } from 'src/engine/metadata-modules/view/enums/view-contract-responsible-type.enum';

@InputType()
export class ViewContractUniverseInput {
  @Field()
  objectNameSingular: string;

  @Field()
  filterDescription: string;
}

@InputType()
export class ViewContractFieldSourceEntryInput {
  @Field()
  fieldName: string;

  @Field(() => ViewContractFieldSource)
  source: ViewContractFieldSource;

  @Field({ nullable: true })
  note?: string;
}

@InputType()
export class ViewContractResponsibleInput {
  @Field(() => ViewContractResponsibleType)
  type: ViewContractResponsibleType;

  @Field()
  reference: string;
}

@InputType()
export class ViewContractEventInput {
  @Field()
  eventName: string;

  @Field(() => [String])
  fieldNames: string[];

  @Field(() => ViewContractResponsibleInput, { nullable: true })
  responsible?: ViewContractResponsibleInput;
}

// Items are optional here so that the service answers with
// VIEW_CONTRACT_REQUIRED and the full list of what is missing. The values are
// checked by viewContractInputSchema, the schema of the AI tools.
@InputType('ViewContractInput')
export class ViewContractGraphqlInput {
  @Field({ nullable: true })
  purpose?: string;

  @Field(() => ViewContractUniverseInput, { nullable: true })
  universe?: ViewContractUniverseInput;

  @Field(() => [ViewContractFieldSourceEntryInput], { nullable: true })
  fieldSources?: ViewContractFieldSourceEntryInput[];

  @Field(() => [ViewContractEventInput], { nullable: true })
  events?: ViewContractEventInput[];

  @Field(() => ViewContractResponsibleInput, { nullable: true })
  responsible?: ViewContractResponsibleInput;

  @Field(() => UUIDScalarType, { nullable: true })
  ownerWorkspaceMemberId?: string;

  @Field(() => Int, { nullable: true })
  expectedFreshnessDays?: number;

  @Field({ nullable: true })
  expiresOn?: string;
}
