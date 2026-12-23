import { type ViewContractInput } from 'src/engine/metadata-modules/view/types/view-contract-input.type';

export type CompleteViewContract = Required<
  Omit<ViewContractInput, 'expiresOn'>
> &
  Pick<ViewContractInput, 'expiresOn'>;
