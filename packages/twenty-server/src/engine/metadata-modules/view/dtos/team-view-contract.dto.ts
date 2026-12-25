import { Field, ObjectType, registerEnumType } from '@nestjs/graphql';

import { ViewContractDTO } from 'src/engine/metadata-modules/view/dtos/view-contract.dto';
import { ViewDTO } from 'src/engine/metadata-modules/view/dtos/view.dto';
import { ViewContractArchiveReason } from 'src/engine/metadata-modules/view/enums/view-contract-archive-reason.enum';

registerEnumType(ViewContractArchiveReason, {
  name: 'ViewContractArchiveReason',
});

@ObjectType('TeamViewContract')
export class TeamViewContractDTO {
  @Field(() => ViewDTO)
  view: ViewDTO;

  @Field(() => ViewContractDTO, { nullable: true })
  contract: ViewContractDTO | null;

  @Field(() => ViewContractArchiveReason, { nullable: true })
  archiveReason: ViewContractArchiveReason | null;
}
