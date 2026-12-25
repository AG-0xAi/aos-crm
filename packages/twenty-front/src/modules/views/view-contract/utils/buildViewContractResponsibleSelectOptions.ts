import { type ViewContractResponsibleOption } from '@/views/view-contract/types/ViewContractResponsibleOption';
import { getViewContractResponsibleKey } from '@/views/view-contract/utils/getViewContractResponsibleKey';
import { parseViewContractResponsibleKey } from '@/views/view-contract/utils/parseViewContractResponsibleKey';
import { t } from '@lingui/core/macro';
import { isNonEmptyString } from '@sniptt/guards';
import { isDefined, isValidUuid } from 'twenty-shared/utils';
import { type SelectOption } from 'twenty-ui/primitives/input';
import { ViewContractResponsibleType } from '~/generated-metadata/graphql';

// A saved responsible that is not among the options stays visible, so nobody
// replaces it without noticing. It shows its name as long as it still exists.
export const buildViewContractResponsibleSelectOptions = ({
  options,
  knownResponsibles,
  selectedKey,
}: {
  options: ViewContractResponsibleOption[];
  knownResponsibles: ViewContractResponsibleOption[];
  selectedKey: string | null;
}): SelectOption<string>[] => {
  const labelByType: Record<ViewContractResponsibleType, string> = {
    [ViewContractResponsibleType.AGENT]: t`Agent`,
    [ViewContractResponsibleType.WORKFLOW]: t`Workflow`,
    [ViewContractResponsibleType.SKILL]: t`Skill`,
    [ViewContractResponsibleType.INTEGRATION]: t`Integration`,
  };
  const toSelectOption = ({
    type,
    id,
    label,
  }: ViewContractResponsibleOption) => ({
    value: getViewContractResponsibleKey({ type, reference: id }, options),
    label: isNonEmptyString(label) ? label : t`Untitled`,
    contextualText: labelByType[type],
  });
  const selectOptions = options.map(toSelectOption);

  if (
    !isDefined(selectedKey) ||
    !selectedKey.includes(':') ||
    selectOptions.some(({ value }) => value === selectedKey)
  ) {
    return selectOptions;
  }

  const { type, reference } = parseViewContractResponsibleKey(selectedKey);

  // The server lists only the workflows the user can see
  const unknownLabel =
    type === ViewContractResponsibleType.WORKFLOW
      ? t`You cannot see this workflow: it is private or no longer exists`
      : t`No longer exists`;

  const knownResponsible = knownResponsibles.find(
    (option) => option.type === type && option.id === reference,
  );

  return [
    isDefined(knownResponsible)
      ? toSelectOption(knownResponsible)
      : {
          value: selectedKey,
          label: isValidUuid(reference) ? unknownLabel : reference,
          contextualText: labelByType[type],
        },
    ...selectOptions,
  ];
};
