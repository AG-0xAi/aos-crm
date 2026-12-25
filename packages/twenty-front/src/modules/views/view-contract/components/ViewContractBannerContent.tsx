import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { useObjectMetadataItems } from '@/object-metadata/hooks/useObjectMetadataItems';
import { useHasPermissionFlag } from '@/settings/roles/hooks/useHasPermissionFlag';
import { useAtomState } from '@/ui/utilities/state/jotai/hooks/useAtomState';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { useOpenViewContractDialog } from '@/views/view-contract/hooks/useOpenViewContractDialog';
import { viewContractBannerDismissalsState } from '@/views/view-contract/states/viewContractBannerDismissalsState';
import { getViewContractEventLabel } from '@/views/view-contract/utils/getViewContractEventLabel';
import { useQuery } from '@apollo/client/react';
import { styled } from '@linaria/react';
import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { isDefined } from 'twenty-shared/utils';
import { Banner } from 'twenty-ui/primitives/feedback';
import { themeCssVariables } from 'twenty-ui/theme';
import {
  PermissionFlagType,
  ViewContractBannerDocument,
  ViewContractStatus,
} from '~/generated-metadata/graphql';

// The view below would otherwise squeeze it and cut its text on small screens
const StyledBanner = styled(Banner)`
  flex-shrink: 0;
`;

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
  const hasViewsPermission = useHasPermissionFlag(PermissionFlagType.VIEWS);
  const { openViewContractDialog } = useOpenViewContractDialog();
  const { objectMetadataItems } = useObjectMetadataItems();

  const { data } = useQuery(ViewContractBannerDocument, {
    variables: { viewId },
    fetchPolicy: 'cache-and-network',
  });
  const banner = data?.viewContractBanner;

  if (!isDefined(banner)) {
    return null;
  }

  // The status key tells two periods of the same status apart
  const dismissalKey = `${currentWorkspaceMember?.id}:${viewId}`;

  if (viewContractBannerDismissals[dismissalKey] === banner.statusKey) {
    return null;
  }

  const getTitle = () => {
    if (banner.status === ViewContractStatus.INCOMPLETE) {
      return banner.missingEventNames.length > 0
        ? t`Some events of this view have no active trigger`
        : t`The contract of this view is incomplete`;
    }

    const days = banner.daysWithoutDataChanges;

    if (!isDefined(days)) {
      return t`This view is out of date`;
    }

    return plural(days, {
      one: 'This view has not been updated for # day',
      other: 'This view has not been updated for # days',
    });
  };

  const missingEvents = banner.missingEventNames
    .map((eventName) =>
      getViewContractEventLabel(eventName, objectMetadataItems),
    )
    .join(', ');
  const { ownerName } = banner;

  return (
    <StyledBanner role="status" status="warning" variant="soft">
      <StyledText>
        <strong>{getTitle()}</strong>
        {missingEvents !== '' && (
          <span>{t`No active trigger when: ${missingEvents}`}</span>
        )}
        <span>
          {isDefined(ownerName) ? t`Owner: ${ownerName}` : t`It has no owner`}
        </span>
      </StyledText>
      {hasViewsPermission && (
        <Banner.Action onClick={() => openViewContractDialog({ viewId })}>
          {t`View contract`}
        </Banner.Action>
      )}
      <Banner.Action
        onClick={() =>
          setViewContractBannerDismissals((previousDismissals) => ({
            ...previousDismissals,
            [dismissalKey]: banner.statusKey,
          }))
        }
      >
        {t`Hide`}
      </Banner.Action>
    </StyledBanner>
  );
};
