import { type ViewContractResponsibleOption } from '@/views/view-contract/types/ViewContractResponsibleOption';
import { getViewContractResponsibleKey } from '@/views/view-contract/utils/getViewContractResponsibleKey';
import { parseViewContractResponsibleKey } from '@/views/view-contract/utils/parseViewContractResponsibleKey';
import { t } from '@lingui/core/macro';
import { isNonEmptyString } from '@sniptt/guards';
import { isDefined } from 'twenty-shared/utils';
import { type SelectOption } from 'twenty-ui/primitives/input';
import { ViewContractResponsibleType } from '~/generated-metadata/graphql';

// A saved responsible that is not among the options stays visible, so nobody
// replaces it without noticing
export const buildViewContractResponsibleSelectOptions = ({
  options,
  selectedKey,
}: {
  options: ViewContractResponsibleOption[];
  selectedKey: string | null;
}): SelectOption<string>[] => {
  const labelByType: Record<ViewContractResponsibleType, string> = {
    [ViewContractResponsibleType.AGENT]: t`Agent`,
    [ViewContractResponsibleType.WORKFLOW]: t`Workflow`,
    [ViewContractResponsibleType.SKILL]: t`Skill`,
    [ViewContractResponsibleType.INTEGRATION]: t`Integration`,
  };
  const selectOptions = options.map(({ type, id, label }) => ({
    value: getViewContractResponsibleKey({ type, reference: id }, options),
    label: isNonEmptyString(label) ? label : t`Untitled`,
    contextualText: labelByType[type],
  }));

  if (
    !isDefined(selectedKey) ||
    !selectedKey.includes(':') ||
    selectOptions.some(({ value }) => value === selectedKey)
  ) {
    return selectOptions;
  }

  const { type, reference } = parseViewContractResponsibleKey(selectedKey);

  return [
    {
      value: selectedKey,
      label: reference,
      contextualText: labelByType[type],
    },
    ...selectOptions,
  ];
};
