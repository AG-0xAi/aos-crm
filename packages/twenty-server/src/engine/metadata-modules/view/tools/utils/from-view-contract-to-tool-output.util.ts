import { type ViewContractEntity } from 'src/engine/metadata-modules/view/entities/view-contract.entity';

export const fromViewContractToToolOutput = ({
  status,
  purpose,
  universe,
  fieldSources,
  events,
  responsible,
  ownerWorkspaceMemberId,
  expectedFreshnessDays,
  expiresOn,
  lastDataChangeAt,
  lastReviewedAt,
}: ViewContractEntity) => ({
  status,
  purpose,
  universe,
  fieldSources,
  events,
  responsible,
  ownerWorkspaceMemberId,
  expectedFreshnessDays,
  expiresOn,
  lastDataChangeAt,
  lastReviewedAt,
});
