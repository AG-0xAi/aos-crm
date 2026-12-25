import { Field, Int, ObjectType } from '@nestjs/graphql';

import { ViewContractStatus } from 'src/engine/metadata-modules/view/enums/view-contract-status.enum';

// Readable by members without the VIEWS permission: add nothing the banner does
// not show
@ObjectType('ViewContractBanner')
export class ViewContractBannerDTO {
  @Field(() => ViewContractStatus)
  status: ViewContractStatus;

  @Field(() => Int, { nullable: true })
  daysWithoutDataChanges: number | null;

  @Field(() => [String])
  missingEventNames: string[];

  @Field(() => String, { nullable: true })
  ownerName: string | null;

  @Field()
  isOwnedByCurrentMember: boolean;

  @Field({ description: 'Opaque, changes when the status changes' })
  statusKey: string;
}
