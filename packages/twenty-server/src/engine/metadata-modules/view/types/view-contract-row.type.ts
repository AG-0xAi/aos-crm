import { type ViewContractEntity } from 'src/engine/metadata-modules/view/entities/view-contract.entity';

export type ViewContractRow = Pick<
  ViewContractEntity,
  | 'viewId'
  | 'purpose'
  | 'universe'
  | 'fieldSources'
  | 'events'
  | 'responsible'
  | 'ownerWorkspaceMemberId'
  | 'expectedFreshnessDays'
  | 'expiresOn'
  | 'status'
  | 'statusChangedAt'
  | 'lastDataChangeAt'
  | 'taskId'
  | 'taskBody'
  | 'selectWarnings'
>;
