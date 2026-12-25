import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { useAtomState } from '@/ui/utilities/state/jotai/hooks/useAtomState';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { useGetViewContractOwnerName } from '@/views/view-contract/hooks/useGetViewContractOwnerName';
import { useOpenViewContractDialog } from '@/views/view-contract/hooks/useOpenViewContractDialog';
import { viewContractBannerDismissalsState } from '@/views/view-contract/states/viewContractBannerDismissalsState';
import { useQuery } from '@apollo/client/react';
import { styled } from '@linaria/react';
import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { isDefined } from 'twenty-shared/utils';
import { Banner } from 'twenty-ui/primitives/feedback';
import { themeCssVariables } from 'twenty-ui/theme';
import {
  ViewContractBannerDocument,
  ViewContractMissingTriggersDocument,
  ViewContractStatus,
} from '~/generated-metadata/graphql';

const DAY_IN_MS = 24 * 60 * 60 * 1000;

const StyledText = styled.div`
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 0 ${themeCssVariables.spacing[2]};
  min-width: 0;
`;

export const ViewContractBannerContent = ({ viewId }: { viewId: string }) => {
  const { t } = useLingui();
  const currentWorkspaceMember = useAtomStateValue(currentWorkspaceMemberState);
  const [viewContractBannerDismissals, setViewContractBannerDismissals] =
    useAtomState(viewContractBannerDismissalsState);
  const { getViewContractOwnerName } = useGetViewContractOwnerName();
  const { openViewContractDialog } = useOpenViewContractDialog();

  const { data } = useQuery(ViewContractBannerDocument, {
    variables: { viewId },
    fetchPolicy: 'cache-and-network',
  });
  const contract = data?.viewContract;
  const isIncomplete = contract?.status === ViewContractStatus.INCOMPLETE;

  const { data: missingTriggersData } = useQuery(
    ViewContractMissingTriggersDocument,
    {
      variables: {
        events: (contract?.events ?? []).map(
          ({ eventName, fieldNames, responsible }) => ({
            eventName,
            fieldNames,
            responsible: isDefined(responsible)
              ? {
                  type: responsible.type,
                  reference: responsible.reference,
                }
              : undefined,
          }),
        ),
      },
      skip: !isIncomplete || contract.events.length === 0,
      fetchPolicy: 'cache-and-network',
    },
  );

  if (
    !isDefined(contract) ||
    (!isIncomplete && contract.status !== ViewContractStatus.STALE)
  ) {
    return null;
  }

  // The date of the status change tells two periods of the same status apart
  const dismissalKey = `${currentWorkspaceMember?.id}:${viewId}`;
  const dismissal = `${contract.status}:${contract.statusChangedAt ?? ''}`;

  if (viewContractBannerDismissals[dismissalKey] === dismissal) {
    return null;
  }

  const getTitle = () => {
    if (isIncomplete) {
      return t`Nobody is set to keep this view up to date`;
    }

    if (!isDefined(contract.lastDataChangeAt)) {
      return t`This view is out of date`;
    }

    const days = Math.floor(
      (Date.now() - new Date(contract.lastDataChangeAt).getTime()) / DAY_IN_MS,
    );

    return plural(days, {
      one: 'This view has not been updated for # day',
      other: 'This view has not been updated for # days',
    });
  };

  const missingEvents = isIncomplete
    ? (missingTriggersData?.viewContractMissingTriggers ?? []).join(', ')
    : '';
  const ownerName = isDefined(contract.ownerWorkspaceMemberId)
    ? getViewContractOwnerName(contract.ownerWorkspaceMemberId)
    : null;

  return (
    <Banner role="status" status="warning" variant="soft">
      <StyledText>
        <strong>{getTitle()}</strong>
        {missingEvents !== '' && (
          <span>{t`Missing events: ${missingEvents}`}</span>
        )}
        <span>
          {isDefined(ownerName) ? t`Owner: ${ownerName}` : t`It has no owner`}
        </span>
      </StyledText>
      <Banner.Action onClick={() => openViewContractDialog({ viewId })}>
        {t`View contract`}
      </Banner.Action>
      <Banner.Action
        onClick={() =>
          setViewContractBannerDismissals((previousDismissals) => ({
            ...previousDismissals,
            [dismissalKey]: dismissal,
          }))
        }
      >
        {t`Hide`}
      </Banner.Action>
    </Banner>
  );
};
