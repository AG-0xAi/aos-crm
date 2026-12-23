import { isDefined } from 'twenty-shared/utils';

import { checkStringIsDatabaseEventAction } from 'src/engine/api/graphql/graphql-query-runner/utils/check-string-is-database-event-action';
import { type WorkflowAutomatedTriggerMaps } from 'src/engine/core-modules/workflow/types/workflow-automated-trigger-maps.type';
import {
  isCachedCronTrigger,
  isCachedDatabaseEventTrigger,
} from 'src/engine/core-modules/workflow/utils/cached-workflow-automated-trigger.util';
import { findActiveAgentTriggers } from 'src/engine/metadata-modules/ai/ai-agent-trigger/utils/find-active-agent-triggers.util';
import { type FlatAgentMaps } from 'src/engine/metadata-modules/flat-agent/types/flat-agent-maps.type';
import { type CompleteViewContract } from 'src/engine/metadata-modules/view/types/complete-view-contract.type';
import { computeTriggerEventNamesMatchingEvent } from 'src/engine/workspace-event-emitter/utils/compute-trigger-event-names-matching-event.util';

type ViewContractEvent = CompleteViewContract['events'][number];

// Agents can listen with wildcards, workflows cannot. A business event label is
// not a record event, so only a CRON trigger or an integration can cover it.
const getAgentTriggerEventNames = (eventName: string): string[] =>
  checkStringIsDatabaseEventAction(eventName.split('.')[1] ?? '')
    ? computeTriggerEventNamesMatchingEvent(eventName)
    : [];

export const findViewContractEventsWithoutTrigger = ({
  events,
  workflowAutomatedTriggerMaps,
  flatAgentMaps,
  findResponsibleIds,
}: {
  events: ViewContractEvent[];
  workflowAutomatedTriggerMaps: WorkflowAutomatedTriggerMaps;
  flatAgentMaps: FlatAgentMaps;
  findResponsibleIds: (
    responsible: NonNullable<ViewContractEvent['responsible']>,
  ) => string[];
}): string[] => {
  const workflowTriggers = Object.values(
    workflowAutomatedTriggerMaps.byWorkflowId,
  );
  const agentDatabaseEventTriggers = findActiveAgentTriggers({
    flatAgentMaps,
    type: 'DATABASE_EVENT',
  });
  const agentCronTriggers = findActiveAgentTriggers({
    flatAgentMaps,
    type: 'CRON',
  });

  const hasActiveTrigger = ({
    eventName,
    responsible,
  }: ViewContractEvent): boolean => {
    if (responsible?.type === 'INTEGRATION') {
      return true;
    }

    const agentEventNames = getAgentTriggerEventNames(eventName);
    const workflowIds = workflowTriggers
      .filter(
        (trigger) =>
          isCachedDatabaseEventTrigger(trigger) &&
          trigger.settings.eventName === eventName,
      )
      .map(({ workflowId }) => workflowId);
    const agentIds = agentDatabaseEventTriggers
      .filter(({ trigger }) =>
        agentEventNames.includes(trigger.settings.eventName),
      )
      .map(({ flatAgent }) => flatAgent.id);

    if (!isDefined(responsible)) {
      return workflowIds.length > 0 || agentIds.length > 0;
    }

    const candidateIds =
      responsible.type === 'WORKFLOW'
        ? [
            ...workflowIds,
            ...workflowTriggers
              .filter(isCachedCronTrigger)
              .map(({ workflowId }) => workflowId),
          ]
        : [
            ...agentIds,
            ...agentCronTriggers.map(({ flatAgent }) => flatAgent.id),
          ];

    return findResponsibleIds(responsible).some((id) =>
      candidateIds.includes(id),
    );
  };

  return [
    ...new Set(
      events
        .filter((event) => !hasActiveTrigger(event))
        .map(({ eventName }) => eventName),
    ),
  ];
};
