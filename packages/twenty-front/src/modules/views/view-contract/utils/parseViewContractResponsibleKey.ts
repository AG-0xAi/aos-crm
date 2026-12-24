import {
  type ViewContractResponsibleInput,
  type ViewContractResponsibleType,
} from '~/generated-metadata/graphql';

export const parseViewContractResponsibleKey = (
  responsibleKey: string,
): ViewContractResponsibleInput => {
  const separatorIndex = responsibleKey.indexOf(':');

  return {
    type: responsibleKey.slice(
      0,
      separatorIndex,
    ) as ViewContractResponsibleType,
    reference: responsibleKey.slice(separatorIndex + 1),
  };
};
