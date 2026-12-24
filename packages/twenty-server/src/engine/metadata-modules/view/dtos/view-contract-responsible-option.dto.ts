import { Field, ObjectType } from '@nestjs/graphql';

import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';
import { ViewContractResponsibleType } from 'src/engine/metadata-modules/view/enums/view-contract-responsible-type.enum';

@ObjectType('ViewContractResponsibleOption')
export class ViewContractResponsibleOptionDTO {
  @Field(() => ViewContractResponsibleType)
  type: ViewContractResponsibleType;

  @Field(() => UUIDScalarType)
  id: string;

  @Field(() => String, {
    nullable: true,
    description:
      'Other id of a workflow. A contract may reference it instead of `id`',
  })
  workspaceWorkflowId: string | null;

  @Field()
  name: string;

  @Field()
  label: string;

  @Field()
  hasActiveTrigger: boolean;

  @Field({
    description:
      'False for inactive skills and for system agents and workflows: a saved contract may name them, but they are not offered as new choices',
  })
  isSelectable: boolean;
}
