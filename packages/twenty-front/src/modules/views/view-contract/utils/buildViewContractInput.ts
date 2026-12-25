import { type ViewContractDraft } from '@/views/view-contract/types/ViewContractDraft';
import { buildViewContractEventInputs } from '@/views/view-contract/utils/buildViewContractEventInputs';
import { parseViewContractResponsibleKey } from '@/views/view-contract/utils/parseViewContractResponsibleKey';
import { isNonEmptyString } from '@sniptt/guards';
import { isDefined } from 'twenty-shared/utils';
import { type ViewContractInput } from '~/generated-metadata/graphql';

export const buildViewContractInput = (
  draft: ViewContractDraft,
  objectNameSingular: string,
): ViewContractInput => ({
  purpose: draft.purpose.trim(),
  universe: {
    objectNameSingular,
    filterDescription: draft.filterDescription.trim(),
  },
  fieldSources: draft.fieldSources.flatMap(({ fieldName, source, note }) =>
    isDefined(source) ? [{ fieldName, source, note }] : [],
  ),
  events: buildViewContractEventInputs(draft.events),
  responsible: isDefined(draft.responsibleKey)
    ? parseViewContractResponsibleKey(draft.responsibleKey)
    : undefined,
  ownerWorkspaceMemberId: draft.ownerWorkspaceMemberId ?? undefined,
  expectedFreshnessDays: Number(draft.expectedFreshnessDays),
  expiresOn: isNonEmptyString(draft.expiresOn) ? draft.expiresOn : undefined,
});
