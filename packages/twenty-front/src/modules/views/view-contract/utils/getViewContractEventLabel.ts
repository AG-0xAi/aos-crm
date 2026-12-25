import { t } from '@lingui/core/macro';

export const getViewContractEventLabel = (eventName: string): string => {
  const action = eventName.split('.').pop();

  switch (action) {
    case 'created':
      return t`a record is created`;
    case 'updated':
      return t`a record is updated`;
    case 'upserted':
      return t`a record is created or updated`;
    case 'deleted':
      return t`a record is deleted`;
    default:
      return eventName;
  }
};
