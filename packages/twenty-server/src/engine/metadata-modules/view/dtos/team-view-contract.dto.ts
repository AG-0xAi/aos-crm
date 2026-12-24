import { Field, ObjectType } from '@nestjs/graphql';

import { ViewContractDTO } from 'src/engine/metadata-modules/view/dtos/view-contract.dto';
import { ViewDTO } from 'src/engine/metadata-modules/view/dtos/view.dto';

@ObjectType('TeamViewContract')
export class TeamViewContractDTO {
  @Field(() => ViewDTO)
  view: ViewDTO;

  @Field(() => ViewContractDTO, { nullable: true })
  contract: ViewContractDTO | null;
}
