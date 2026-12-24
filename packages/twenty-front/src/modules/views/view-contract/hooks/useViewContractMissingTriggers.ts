import { type ViewContractEventDraft } from '@/views/view-contract/types/ViewContractDraft';
import { buildViewContractEventInputs } from '@/views/view-contract/utils/buildViewContractEventInputs';
import { isViewContractEventComplete } from '@/views/view-contract/utils/isViewContractEventComplete';
import { useQuery } from '@apollo/client/react';
import { isDefined } from 'twenty-shared/utils';
import { useDebounce } from 'use-debounce';
import { ViewContractMissingTriggersDocument } from '~/generated-metadata/graphql';

const CHECK_DELAY_IN_MS = 300;

type ViewContractTriggerCheck =
  | { status: 'checking' }
  | { status: 'failed' }
  | { status: 'checked'; missingTriggers: string[] };

// The server decides which events have a trigger, with the same rules it
// applies when the contract is saved
export const useViewContractMissingTriggers = (
  events: ViewContractEventDraft[],
): ViewContractTriggerCheck => {
  const eventInputs = buildViewContractEventInputs(
    events.filter(isViewContractEventComplete),
  );
  const serializedEvents = JSON.stringify(eventInputs);
  const [checkedSerializedEvents] = useDebounce(
    serializedEvents,
    CHECK_DELAY_IN_MS,
  );
  const hasEvents = eventInputs.length > 0;

  const { data, error, loading } = useQuery(
    ViewContractMissingTriggersDocument,
    {
      variables: { events: JSON.parse(checkedSerializedEvents) },
      skip: checkedSerializedEvents === '[]',
      fetchPolicy: 'no-cache',
    },
  );

  if (!hasEvents) {
    return { status: 'checked', missingTriggers: [] };
  }

  if (serializedEvents !== checkedSerializedEvents || loading) {
    return { status: 'checking' };
  }

  if (isDefined(error) || !isDefined(data)) {
    return { status: 'failed' };
  }

  return {
    status: 'checked',
    missingTriggers: data.viewContractMissingTriggers,
  };
};
