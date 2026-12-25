import { t } from '@lingui/core/macro';
import { isDefined } from 'twenty-shared/utils';

export const getViewContractEventLabel = (
  eventName: string,
  objectMetadataItems: { nameSingular: string; labelSingular: string }[],
): string => {
  const [objectNameSingular, action, ...rest] = eventName.split('.');
  const objectLabel = objectMetadataItems.find(
    ({ nameSingular }) => nameSingular === objectNameSingular,
  )?.labelSingular;

  if (!isDefined(objectLabel) || rest.length > 0) {
    return eventName;
  }

  switch (action) {
    case 'created':
      return t`${objectLabel}: a record is created`;
    case 'updated':
      return t`${objectLabel}: a record is updated`;
    case 'upserted':
      return t`${objectLabel}: a record is created or updated`;
    case 'deleted':
      return t`${objectLabel}: a record is deleted`;
    default:
      return eventName;
  }
};
