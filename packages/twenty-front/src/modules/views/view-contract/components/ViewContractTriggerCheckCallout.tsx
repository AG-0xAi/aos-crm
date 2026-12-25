import { type useViewContractMissingTriggers } from '@/views/view-contract/hooks/useViewContractMissingTriggers';
import { useLingui } from '@lingui/react/macro';
import { isDefined } from 'twenty-shared/utils';
import { Callout } from 'twenty-ui/components/feedback';
import { IconAlertTriangle } from 'twenty-ui/icon';

type ViewContractTriggerCheckCalloutProps = {
  triggerCheck: ReturnType<typeof useViewContractMissingTriggers>;
  ownerName?: string;
};

export const ViewContractTriggerCheckCallout = ({
  triggerCheck,
  ownerName,
}: ViewContractTriggerCheckCalloutProps) => {
  const { t } = useLingui();

  if (triggerCheck.status === 'checking') {
    return <div role="status">{t`Checking the triggers of the events...`}</div>;
  }

  if (triggerCheck.status === 'failed') {
    return (
      <Callout
        role="status"
        status="warning"
        fullWidth
        icon={<IconAlertTriangle size={16} aria-hidden="true" />}
        title={t`The triggers could not be checked`}
        description={t`You can still save. If an event has no active trigger, the contract will be Incomplete and its owner will get a task.`}
      />
    );
  }

  if (triggerCheck.missingTriggers.length === 0) {
    return null;
  }

  const eventNames = triggerCheck.missingTriggers.join(', ');

  return (
    <Callout
      role="status"
      status="warning"
      fullWidth
      icon={<IconAlertTriangle size={16} aria-hidden="true" />}
      title={t`This contract will be Incomplete`}
      description={
        isDefined(ownerName)
          ? t`No active trigger covers: ${eventNames}. You can save it anyway, and ${ownerName} will get a task to complete it.`
          : t`No active trigger covers: ${eventNames}. You can save it anyway, and the owner will get a task to complete it.`
      }
    />
  );
};
