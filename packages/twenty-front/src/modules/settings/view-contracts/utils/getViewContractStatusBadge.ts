import { t } from '@lingui/core/macro';
import { type ThemeColor } from 'twenty-ui/theme';
import { ViewContractStatusFilter } from '~/generated-metadata/graphql';

export const getViewContractStatusBadge = (
  status: ViewContractStatusFilter,
): { label: string; color: ThemeColor } => {
  switch (status) {
    case ViewContractStatusFilter.VALID:
      return { label: t`Valid`, color: 'green' };
    case ViewContractStatusFilter.INCOMPLETE:
      return { label: t`Incomplete`, color: 'orange' };
    case ViewContractStatusFilter.STALE:
      return { label: t`Outdated`, color: 'yellow' };
    case ViewContractStatusFilter.ARCHIVED:
      return { label: t`Archived`, color: 'gray' };
    case ViewContractStatusFilter.NONE:
      return { label: t`No contract`, color: 'gray' };
  }
};
