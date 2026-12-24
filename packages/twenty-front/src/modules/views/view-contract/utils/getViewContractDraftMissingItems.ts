import { type ViewContractDraft } from '@/views/view-contract/types/ViewContractDraft';
import { isViewContractEventComplete } from '@/views/view-contract/utils/isViewContractEventComplete';
import { t } from '@lingui/core/macro';
import { isNonEmptyString } from '@sniptt/guards';
import { isDefined } from 'twenty-shared/utils';

const MAX_FRESHNESS_DAYS = 3650;

export const getViewContractDraftMissingItems = (
  draft: ViewContractDraft,
): string[] => {
  const freshnessDays = Number(draft.expectedFreshnessDays);
  const isFreshnessValid =
    Number.isInteger(freshnessDays) &&
    freshnessDays >= 1 &&
    freshnessDays <= MAX_FRESHNESS_DAYS;

  return [
    { label: t`purpose`, isPresent: isNonEmptyString(draft.purpose.trim()) },
    {
      label: t`which records it shows`,
      isPresent: isNonEmptyString(draft.filterDescription.trim()),
    },
    {
      label: t`the source of every field`,
      isPresent:
        draft.fieldSources.length > 0 &&
        draft.fieldSources.every(({ source }) => isDefined(source)),
    },
    {
      label: t`the name, fields and integration of every event`,
      isPresent: draft.events.every(isViewContractEventComplete),
    },
    {
      label: t`who keeps it up to date`,
      isPresent: isDefined(draft.responsibleKey),
    },
    { label: t`owner`, isPresent: isDefined(draft.ownerWorkspaceMemberId) },
    {
      label: t`a freshness between 1 and ${MAX_FRESHNESS_DAYS} days`,
      isPresent: isFreshnessValid,
    },
  ]
    .filter(({ isPresent }) => !isPresent)
    .map(({ label }) => label);
};
