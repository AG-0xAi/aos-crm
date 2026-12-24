import { type ViewContractDraft } from '@/views/view-contract/types/ViewContractDraft';
import { type ViewContractResponsibleOption } from '@/views/view-contract/types/ViewContractResponsibleOption';
import { getViewContractResponsibleKey } from '@/views/view-contract/utils/getViewContractResponsibleKey';
import { isDefined } from 'twenty-shared/utils';
import { v4 } from 'uuid';
import {
  type ViewContractFormQuery,
  ViewContractResponsibleType,
} from '~/generated-metadata/graphql';

const DEFAULT_FRESHNESS_DAYS = 7;

export const buildViewContractDraft = ({
  contract,
  visibleFieldNames,
  objectFieldNames,
  responsibleOptions,
  currentWorkspaceMemberId,
}: {
  contract: ViewContractFormQuery['viewContract'];
  visibleFieldNames: string[];
  objectFieldNames: string[];
  responsibleOptions: ViewContractResponsibleOption[];
  currentWorkspaceMemberId?: string;
}): ViewContractDraft => {
  // A field deleted since the contract was saved would make the save fail
  const existingFieldSources = (contract?.fieldSources ?? []).filter(
    ({ fieldName }) => objectFieldNames.includes(fieldName),
  );
  const fieldNames = new Set([
    ...visibleFieldNames,
    ...existingFieldSources.map(({ fieldName }) => fieldName),
  ]);

  return {
    purpose: contract?.purpose ?? '',
    filterDescription: contract?.universe?.filterDescription ?? '',
    fieldSources: [...fieldNames].map((fieldName) => {
      const existing = existingFieldSources.find(
        (fieldSource) => fieldSource.fieldName === fieldName,
      );

      return {
        fieldName,
        source: existing?.source ?? null,
        note: existing?.note ?? undefined,
      };
    }),
    events: (contract?.events ?? []).map(
      ({ eventName, fieldNames: eventFieldNames, responsible }) => ({
        id: v4(),
        eventName,
        fieldNames: eventFieldNames.filter((fieldName) =>
          objectFieldNames.includes(fieldName),
        ),
        responsibleKey: isDefined(responsible)
          ? getViewContractResponsibleKey(responsible, responsibleOptions)
          : null,
        integrationName:
          responsible?.type === ViewContractResponsibleType.INTEGRATION
            ? responsible.reference
            : '',
      }),
    ),
    responsibleKey: isDefined(contract?.responsible)
      ? getViewContractResponsibleKey(contract.responsible, responsibleOptions)
      : null,
    ownerWorkspaceMemberId:
      contract?.ownerWorkspaceMemberId ?? currentWorkspaceMemberId ?? null,
    expectedFreshnessDays: String(
      contract?.expectedFreshnessDays ?? DEFAULT_FRESHNESS_DAYS,
    ),
    expiresOn: contract?.expiresOn ?? '',
  };
};
