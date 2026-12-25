import { Field, Int, ObjectType, registerEnumType } from '@nestjs/graphql';

import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';
import { ViewContractFieldSource } from 'src/engine/metadata-modules/view/enums/view-contract-field-source.enum';
import { ViewContractResponsibleType } from 'src/engine/metadata-modules/view/enums/view-contract-responsible-type.enum';
import { ViewContractStatus } from 'src/engine/metadata-modules/view/enums/view-contract-status.enum';

registerEnumType(ViewContractStatus, { name: 'ViewContractStatus' });
registerEnumType(ViewContractFieldSource, { name: 'ViewContractFieldSource' });
registerEnumType(ViewContractResponsibleType, {
  name: 'ViewContractResponsibleType',
});

@ObjectType('ViewContractUniverse')
export class ViewContractUniverseDTO {
  @Field()
  objectNameSingular: string;

  @Field()
  filterDescription: string;
}

@ObjectType('ViewContractFieldSourceEntry')
export class ViewContractFieldSourceEntryDTO {
  @Field()
  fieldName: string;

  @Field(() => ViewContractFieldSource)
  source: ViewContractFieldSource;

  @Field(() => String, { nullable: true })
  note?: string | null;
}

@ObjectType('ViewContractResponsible')
export class ViewContractResponsibleDTO {
  @Field(() => ViewContractResponsibleType)
  type: `${ViewContractResponsibleType}`;

  @Field()
  reference: string;
}

@ObjectType('ViewContractEvent')
export class ViewContractEventDTO {
  @Field()
  eventName: string;

  @Field(() => [String])
  fieldNames: string[];

  @Field(() => ViewContractResponsibleDTO, { nullable: true })
  responsible?: ViewContractResponsibleDTO | null;
}

@ObjectType('ViewContract')
export class ViewContractDTO {
  @Field(() => UUIDScalarType)
  viewId: string;

  @Field(() => ViewContractStatus)
  status: ViewContractStatus;

  @Field(() => Date, {
    nullable: true,
    description:
      'When the contract entered its current status. For an archived one, the archive date.',
  })
  statusChangedAt: Date | null;

  @Field(() => String, { nullable: true })
  purpose: string | null;

  @Field(() => ViewContractUniverseDTO, { nullable: true })
  universe: ViewContractUniverseDTO | null;

  @Field(() => [ViewContractFieldSourceEntryDTO])
  fieldSources: ViewContractFieldSourceEntryDTO[];

  @Field(() => [ViewContractEventDTO])
  events: ViewContractEventDTO[];

  @Field(() => ViewContractResponsibleDTO, { nullable: true })
  responsible: ViewContractResponsibleDTO | null;

  @Field(() => UUIDScalarType, { nullable: true })
  ownerWorkspaceMemberId: string | null;

  @Field(() => Int)
  expectedFreshnessDays: number;

  @Field(() => String, { nullable: true })
  expiresOn: string | null;

  @Field(() => Date, { nullable: true })
  lastDataChangeAt: Date | null;

  @Field(() => Date, { nullable: true })
  lastReviewedAt: Date | null;
}
