import { type ViewContractEventDraft } from '@/views/view-contract/types/ViewContractDraft';
import { type ViewContractResponsibleOption } from '@/views/view-contract/types/ViewContractResponsibleOption';
import { buildViewContractEventInputs } from '@/views/view-contract/utils/buildViewContractEventInputs';
import { isViewContractEventComplete } from '@/views/view-contract/utils/isViewContractEventComplete';
import { useQuery } from '@apollo/client/react';
import { isDefined } from 'twenty-shared/utils';
import { useDebounce } from 'use-debounce';
import {
  ViewContractMissingTriggersDocument,
  ViewContractResponsibleType,
} from '~/generated-metadata/graphql';

const CHECK_DELAY_IN_MS = 300;

type ViewContractTriggerCheck =
  | { status: 'checking' }
  | { status: 'failed' }
  | { status: 'checked'; missingTriggers: string[] };

// The server decides which events have a trigger, with the same rules it
// applies when the contract is saved
export const useViewContractMissingTriggers = (
  events: ViewContractEventDraft[],
  responsibleOptions: ViewContractResponsibleOption[],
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

  const missingTriggers = data.viewContractMissingTriggers;

  // The server answers the same for a private workflow of someone else as for
  // a missing one, so its trigger is unknown rather than missing
  const isTriggerUnknown = (eventName: string) =>
    eventInputs
      .filter((event) => event.eventName === eventName)
      .every(
        ({ responsible }) =>
          responsible?.type === ViewContractResponsibleType.WORKFLOW &&
          !responsibleOptions.some(({ id }) => id === responsible.reference),
      );
  const knownMissingTriggers = missingTriggers.filter(
    (eventName) => !isTriggerUnknown(eventName),
  );

  return missingTriggers.length > 0 && knownMissingTriggers.length === 0
    ? { status: 'failed' }
    : { status: 'checked', missingTriggers: knownMissingTriggers };
};
