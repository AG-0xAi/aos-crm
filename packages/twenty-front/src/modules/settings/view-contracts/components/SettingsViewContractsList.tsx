import { currentWorkspaceMembersState } from '@/auth/states/currentWorkspaceMembersState';
import { useObjectMetadataItems } from '@/object-metadata/hooks/useObjectMetadataItems';
import { SettingsEmptyPlaceholder } from '@/settings/components/SettingsEmptyPlaceholder';
import { SettingsSectionSkeletonLoader } from '@/settings/components/SettingsSectionSkeletonLoader';
import { SettingsTableListSection } from '@/settings/components/SettingsTableListSection';
import { getViewContractStatusBadge } from '@/settings/view-contracts/utils/getViewContractStatusBadge';
import { Select } from '@/ui/input/components/Select';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { useQuery } from '@apollo/client/react';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { isNonEmptyString } from '@sniptt/guards';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AppPath } from 'twenty-shared/types';
import { getAppPath, isDefined, isWidgetViewType } from 'twenty-shared/utils';
import { Status } from 'twenty-ui/primitives/data-display';
import { Button } from 'twenty-ui/primitives/input';
import { themeCssVariables } from 'twenty-ui/theme';
import {
  ViewContractsDocument,
  type ViewContractsQuery,
  ViewContractStatusFilter,
} from '~/generated-metadata/graphql';
import { formatToHumanReadableDate } from '~/utils/date-utils';

const NO_DATA = '—';

const StyledToolbar = styled.div`
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
  padding-bottom: ${themeCssVariables.spacing[2]};
`;

const StyledEllipsis = styled.span`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const StyledViewLink = styled(Link)`
  color: ${themeCssVariables.font.color.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

type TeamViewContract = ViewContractsQuery['viewContracts'][number] & {
  id: string;
};

export const SettingsViewContractsList = () => {
  const { t } = useLingui();
  const [status, setStatus] = useState<ViewContractStatusFilter | ''>('');
  const [objectMetadataId, setObjectMetadataId] = useState('');

  const { objectMetadataItems } = useObjectMetadataItems();
  const currentWorkspaceMembers = useAtomStateValue(
    currentWorkspaceMembersState,
  );

  const { data, loading, error, refetch } = useQuery(ViewContractsDocument, {
    variables: {
      status: status === '' ? undefined : status,
      objectMetadataId: isNonEmptyString(objectMetadataId)
        ? objectMetadataId
        : undefined,
    },
    fetchPolicy: 'network-only',
    notifyOnNetworkStatusChange: true,
  });

  // The view behind a dashboard widget is not shared on its own, so it only
  // shows here when somebody gave it a contract
  const items: TeamViewContract[] =
    loading || isDefined(error)
      ? []
      : (data?.viewContracts ?? [])
          .filter(
            ({ view, contract }) =>
              isDefined(contract) || !isWidgetViewType(view.type),
          )
          .map((viewContract) => ({
            ...viewContract,
            id: viewContract.view.id,
          }));

  const findObject = (id: string) =>
    objectMetadataItems.find(
      (objectMetadataItem) => objectMetadataItem.id === id,
    );

  const getOwnerName = (ownerWorkspaceMemberId?: string | null) => {
    if (!isDefined(ownerWorkspaceMemberId)) {
      return NO_DATA;
    }

    const owner = currentWorkspaceMembers.find(
      ({ id }) => id === ownerWorkspaceMemberId,
    );
    const name =
      `${owner?.name?.firstName ?? ''} ${owner?.name?.lastName ?? ''}`.trim();

    return isNonEmptyString(name)
      ? name
      : (owner?.userEmail ?? t`Unknown member`);
  };

  const formatDate = (date?: string | null) =>
    isDefined(date) ? formatToHumanReadableDate(date) : NO_DATA;

  return (
    <>
      <SettingsTableListSection<TeamViewContract>
        title={t`Team views`}
        description={t`Who answers for each team view and whether something keeps it up to date`}
        toolbar={
          <StyledToolbar>
            <Select<ViewContractStatusFilter | ''>
              dropdownId="view-contracts-status-filter"
              label={t`Status`}
              value={status}
              emptyOption={{ label: t`Any status`, value: '' }}
              options={[
                ViewContractStatusFilter.VALID,
                ViewContractStatusFilter.INCOMPLETE,
                ViewContractStatusFilter.STALE,
                ViewContractStatusFilter.ARCHIVED,
                ViewContractStatusFilter.NONE,
              ].map((value) => ({
                value,
                label: getViewContractStatusBadge(value).label,
              }))}
              onChange={setStatus}
            />
            <Select<string>
              dropdownId="view-contracts-object-filter"
              label={t`Object`}
              withSearchInput
              value={objectMetadataId}
              emptyOption={{ label: t`Any object`, value: '' }}
              options={objectMetadataItems
                .filter(({ isActive, isSystem }) => isActive && !isSystem)
                .map(({ id, labelPlural }) => ({
                  value: id,
                  label: labelPlural,
                }))}
              onChange={setObjectMetadataId}
            />
          </StyledToolbar>
        }
        items={items}
        columns={[
          {
            label: t`View`,
            overflow: 'hidden',
            Cell: ({ item: { view } }) => {
              const objectNamePlural = findObject(
                view.objectMetadataId,
              )?.namePlural;

              return isDefined(objectNamePlural) &&
                !isWidgetViewType(view.type) ? (
                <StyledViewLink
                  to={getAppPath(
                    AppPath.RecordIndexPage,
                    { objectNamePlural },
                    { viewId: view.id },
                  )}
                >
                  {view.name}
                </StyledViewLink>
              ) : (
                <StyledEllipsis>{view.name}</StyledEllipsis>
              );
            },
          },
          {
            label: t`Object`,
            overflow: 'hidden',
            Cell: ({ item: { view } }) => (
              <StyledEllipsis>
                {findObject(view.objectMetadataId)?.labelPlural ?? NO_DATA}
              </StyledEllipsis>
            ),
          },
          {
            label: t`Owner`,
            overflow: 'hidden',
            Cell: ({ item: { contract } }) => (
              <StyledEllipsis>
                {getOwnerName(contract?.ownerWorkspaceMemberId)}
              </StyledEllipsis>
            ),
          },
          {
            label: t`Status`,
            Cell: ({ item: { contract } }) => {
              const badge = getViewContractStatusBadge(
                ViewContractStatusFilter[contract?.status ?? 'NONE'],
              );

              return (
                <Status color={badge.color} weight="medium">
                  {badge.label}
                </Status>
              );
            },
          },
          {
            label: t`Last data change`,
            Cell: ({ item: { contract } }) => (
              <>{formatDate(contract?.lastDataChangeAt)}</>
            ),
          },
          {
            label: t`Last review`,
            Cell: ({ item: { contract } }) => (
              <>{formatDate(contract?.lastReviewedAt)}</>
            ),
          },
        ]}
        gridAutoColumns="1fr 110px 110px 120px 115px 105px"
      />
      {loading && <SettingsSectionSkeletonLoader />}
      {!loading && isDefined(error) && (
        <div role="alert">
          <SettingsEmptyPlaceholder>
            {t`The contracts could not be loaded`}{' '}
            <Button size="sm" variant="outline" onClick={() => refetch()}>
              {t`Try again`}
            </Button>
          </SettingsEmptyPlaceholder>
        </div>
      )}
      {!loading && !isDefined(error) && items.length === 0 && (
        <SettingsEmptyPlaceholder>
          {status === '' && objectMetadataId === ''
            ? t`There are no team views yet`
            : t`No team view matches these filters`}
        </SettingsEmptyPlaceholder>
      )}
    </>
  );
};
