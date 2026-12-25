import { Field, ObjectType } from '@nestjs/graphql';

import { ViewContractDTO } from 'src/engine/metadata-modules/view/dtos/view-contract.dto';

@ObjectType('SetViewContractResult')
export class SetViewContractResultDTO {
  @Field(() => ViewContractDTO)
  contract: ViewContractDTO;

  @Field(() => [String])
  missingTriggers: string[];
}
