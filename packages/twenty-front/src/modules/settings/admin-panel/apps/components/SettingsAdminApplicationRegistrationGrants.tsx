import { currentUserState } from '@/auth/states/currentUserState';
import { useApolloAdminClient } from '@/settings/admin-panel/apollo/hooks/useApolloAdminClient';
import { SettingsEmptyPlaceholder } from '@/settings/components/SettingsEmptyPlaceholder';
import { SettingsSectionSkeletonLoader } from '@/settings/components/SettingsSectionSkeletonLoader';
import { SettingsTextInput } from '@/ui/input/components/SettingsTextInput';
import { ConfirmationDialog } from '@/ui/layout/dialog/components/ConfirmationDialog';
import { useDialog } from '@/ui/layout/dialog/hooks/useDialog';
import { Table } from '@/ui/layout/table/components/Table';
import { TableBody } from '@/ui/layout/table/components/TableBody';
import { TableCell } from '@/ui/layout/table/components/TableCell';
import { TableHeader } from '@/ui/layout/table/components/TableHeader';
import { TableRow } from '@/ui/layout/table/components/TableRow';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { useMutation, useQuery } from '@apollo/client/react';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import { isDefined } from 'twenty-shared/utils';
import { useToast } from 'twenty-ui/components/feedback';
import { Section } from 'twenty-ui/components/layout';
import { Button } from 'twenty-ui/primitives/input';
import { OverflowingTextWithTooltip } from 'twenty-ui/primitives/typography';
import { themeCssVariables } from 'twenty-ui/theme';
import { useDebounce } from 'use-debounce';
import {
  AdminPanelTopWorkspacesDocument,
  ApplicationRegistrationAvailability,
  FindApplicationRegistrationGrantsDocument,
  GetServerAdminsDocument,
  GrantApplicationRegistrationToWorkspaceDocument,
  RevokeApplicationRegistrationFromWorkspaceDocument,
} from '~/generated-admin/graphql';
import { doNotTranslate } from 'twenty-shared/i18n';
import { formatDate } from '~/utils/date-utils';

const REVOKE_GRANT_DIALOG_ID = 'revoke-application-registration-grant';
const GRANTS_GRID_TEMPLATE_COLUMNS = '2fr 1fr 1fr 100px';
const SEARCH_GRID_TEMPLATE_COLUMNS = '1fr 100px';

const StyledSearchResults = styled.div`
  margin: ${themeCssVariables.spacing[2]} 0 ${themeCssVariables.spacing[4]};
`;

type SettingsAdminApplicationRegistrationGrantsProps = {
  applicationRegistrationId: string;
  availability?: ApplicationRegistrationAvailability;
};

export const SettingsAdminApplicationRegistrationGrants = ({
  applicationRegistrationId,
  availability,
}: SettingsAdminApplicationRegistrationGrantsProps) => {
  const { t } = useLingui();
  const apolloAdminClient = useApolloAdminClient();
  const { enqueueToast } = useToast();
  const { openDialog } = useDialog();
  const currentUser = useAtomStateValue(currentUserState);
  // The workspace search query is guarded by the impersonation permission
  const canSearchWorkspaces = currentUser?.canImpersonate === true;

  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearchTerm] = useDebounce(searchTerm.trim(), 300);
  const [grantToRevoke, setGrantToRevoke] = useState<{
    workspaceId: string;
    name: string;
  }>();

  const grantsQuery = useQuery(FindApplicationRegistrationGrantsDocument, {
    client: apolloAdminClient,
    variables: { applicationRegistrationId },
  });
  const serverAdminsQuery = useQuery(GetServerAdminsDocument, {
    client: apolloAdminClient,
  });
  const searchQuery = useQuery(AdminPanelTopWorkspacesDocument, {
    client: apolloAdminClient,
    variables: { searchTerm: debouncedSearchTerm },
    skip: !canSearchWorkspaces || debouncedSearchTerm === '',
  });

  const mutationOptions = {
    client: apolloAdminClient,
    refetchQueries: [FindApplicationRegistrationGrantsDocument],
    awaitRefetchQueries: true,
  };
  const [grant, { loading: isGranting }] = useMutation(
    GrantApplicationRegistrationToWorkspaceDocument,
    mutationOptions,
  );
  const [revoke, { loading: isRevoking }] = useMutation(
    RevokeApplicationRegistrationFromWorkspaceDocument,
    mutationOptions,
  );

  // The plain "Remove" message is already translated as "delete" elsewhere
  const removeLabel = t({ message: 'Remove', context: 'client access' });
  const grants = grantsQuery.data?.findApplicationRegistrationGrants;
  const searchResults = searchQuery.data?.adminPanelTopWorkspaces;

  const handleGrant = async (workspaceId: string) => {
    try {
      await grant({
        variables: { applicationRegistrationId, workspaceId },
      });
      enqueueToast({ status: 'success', children: t`Client enabled` });
    } catch {
      enqueueToast({
        status: 'error',
        children: t`The client could not be enabled.`,
      });
    }
  };

  const handleRevoke = async () => {
    if (!isDefined(grantToRevoke)) {
      return;
    }

    try {
      await revoke({
        variables: {
          applicationRegistrationId,
          workspaceId: grantToRevoke.workspaceId,
        },
      });
      enqueueToast({ status: 'success', children: t`Client removed` });
    } catch {
      enqueueToast({
        status: 'error',
        children: t`The client could not be removed.`,
      });
    }
  };

  const getGrantedByName = (userId: string | null | undefined) => {
    if (!isDefined(userId)) {
      return '—';
    }

    if (serverAdminsQuery.loading) {
      return '…';
    }

    const admin = serverAdminsQuery.data?.getServerAdmins.find(
      ({ id }) => id === userId,
    );

    if (!isDefined(admin)) {
      return t`User not available`;
    }

    return `${admin.firstName} ${admin.lastName}`.trim() || admin.email;
  };

  const renderSearchResults = () => {
    if (searchTerm.trim() === '') {
      return null;
    }

    if (isDefined(searchQuery.error)) {
      return (
        <SettingsEmptyPlaceholder>{t`The search could not be completed.`}</SettingsEmptyPlaceholder>
      );
    }

    if (!isDefined(searchResults)) {
      return <SettingsSectionSkeletonLoader rowCount={2} />;
    }

    if (searchResults.length === 0) {
      return (
        <SettingsEmptyPlaceholder>{t`No client matches this search.`}</SettingsEmptyPlaceholder>
      );
    }

    return (
      <Table>
        <TableBody>
          {searchResults.map((workspace) => {
            const isGranted = grants?.some(
              ({ workspaceId }) => workspaceId === workspace.id,
            );
            const name = workspace.name || workspace.subdomain;

            return (
              <TableRow
                key={workspace.id}
                gridTemplateColumns={SEARCH_GRID_TEMPLATE_COLUMNS}
              >
                <TableCell minWidth="0" overflow="hidden">
                  <OverflowingTextWithTooltip
                    text={`${name} · ${workspace.subdomain}`}
                  />
                </TableCell>
                <TableCell align="right">
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={
                      isGranted ? t`${name} is enabled` : t`Enable ${name}`
                    }
                    disabled={isGranted || isGranting}
                    onClick={() => handleGrant(workspace.id)}
                  >
                    {isGranted ? t`Already enabled` : t`Enable client`}
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    );
  };

  const renderGrants = () => {
    if (isDefined(grantsQuery.error)) {
      return (
        <SettingsEmptyPlaceholder>{t`The list of enabled clients could not be loaded.`}</SettingsEmptyPlaceholder>
      );
    }

    if (!isDefined(grants)) {
      return <SettingsSectionSkeletonLoader rowCount={2} />;
    }

    if (grants.length === 0) {
      return (
        <SettingsEmptyPlaceholder>{t`No client is enabled yet.`}</SettingsEmptyPlaceholder>
      );
    }

    return (
      <Table>
        <TableRow gridTemplateColumns={GRANTS_GRID_TEMPLATE_COLUMNS}>
          <TableHeader>{t`Client`}</TableHeader>
          <TableHeader>{t`Date`}</TableHeader>
          <TableHeader>{t`Enabled by`}</TableHeader>
          <TableHeader></TableHeader>
        </TableRow>
        <TableBody>
          {grants.map((grantedWorkspace) => {
            const name =
              grantedWorkspace.workspaceName ||
              grantedWorkspace.workspaceSubdomain;

            return (
              <TableRow
                key={grantedWorkspace.id}
                gridTemplateColumns={GRANTS_GRID_TEMPLATE_COLUMNS}
              >
                <TableCell minWidth="0" overflow="hidden">
                  <OverflowingTextWithTooltip
                    text={`${name} · ${grantedWorkspace.workspaceSubdomain}`}
                  />
                </TableCell>
                <TableCell>
                  {formatDate(
                    grantedWorkspace.createdAt,
                    doNotTranslate('MMM d, yyyy · HH:mm'),
                  )}
                </TableCell>
                <TableCell minWidth="0" overflow="hidden">
                  <OverflowingTextWithTooltip
                    text={getGrantedByName(grantedWorkspace.grantedByUserId)}
                  />
                </TableCell>
                <TableCell align="right">
                  <Button
                    size="sm"
                    variant="outline"
                    color="danger"
                    aria-label={t`Remove ${name}`}
                    disabled={isRevoking}
                    onClick={() => {
                      setGrantToRevoke({
                        workspaceId: grantedWorkspace.workspaceId,
                        name,
                      });
                      openDialog(REVOKE_GRANT_DIALOG_ID);
                    }}
                  >
                    {removeLabel}
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    );
  };

  const revokedClientName = grantToRevoke?.name ?? '';

  return (
    <Section.Root>
      <Section.Header
        title={t`Enabled clients`}
        description={
          availability === ApplicationRegistrationAvailability.GRANTED
            ? t`Only these clients can install the app.`
            : t`This list only takes effect when availability is set to "Only enabled clients".`
        }
      />
      {canSearchWorkspaces ? (
        <>
          <SettingsTextInput
            instanceId="application-registration-grant-search"
            label={t`Search a client by name or subdomain`}
            value={searchTerm}
            onChange={setSearchTerm}
            fullWidth
            disableHotkeys
          />
          <StyledSearchResults>{renderSearchResults()}</StyledSearchResults>
        </>
      ) : (
        <SettingsEmptyPlaceholder>{t`Searching clients also requires the server impersonation permission.`}</SettingsEmptyPlaceholder>
      )}
      {renderGrants()}
      <ConfirmationDialog
        dialogId={REVOKE_GRANT_DIALOG_ID}
        title={t`Remove client`}
        subtitle={t`${revokedClientName} will no longer be enabled for this app. Copies already installed stay: nothing is uninstalled.`}
        onConfirmClick={handleRevoke}
        confirmButtonText={removeLabel}
      />
    </Section.Root>
  );
};
