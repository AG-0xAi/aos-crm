import { type MockedResponse } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider as JotaiProvider } from 'jotai';
import { SOURCE_LOCALE } from 'twenty-shared/translations';

import {
  type CurrentUser,
  currentUserState,
} from '@/auth/states/currentUserState';
import { SettingsAdminApplicationRegistrationAccess } from '@/settings/admin-panel/apps/components/SettingsAdminApplicationRegistrationAccess';
import {
  jotaiStore,
  resetJotaiStore,
} from '@/ui/utilities/state/jotai/jotaiStore';
import {
  AdminPanelTopWorkspacesDocument,
  ApplicationRegistrationAvailability,
  FindApplicationRegistrationAvailabilityDocument,
  FindApplicationRegistrationGrantsDocument,
  GetServerAdminsDocument,
  GrantApplicationRegistrationToWorkspaceDocument,
  RevokeApplicationRegistrationFromWorkspaceDocument,
  SetApplicationRegistrationAvailabilityDocument,
} from '~/generated-admin/graphql';
import { ApplicationRegistrationSourceType } from '~/generated-metadata/graphql';
import { dynamicActivate } from '~/utils/i18n/dynamicActivate';

const mockEnqueueToast = jest.fn();

jest.mock('twenty-ui/components/feedback', () => ({
  useToast: () => ({ enqueueToast: mockEnqueueToast }),
}));

dynamicActivate(SOURCE_LOCALE);

const APP_ID = '20202020-0000-4000-8000-000000000001';
const WORKSPACE_ID = '20202020-0000-4000-8000-000000000002';
const ADMIN_ID = '20202020-0000-4000-8000-000000000003';

const availabilityMock = (
  availability: ApplicationRegistrationAvailability,
): MockedResponse => ({
  request: {
    query: FindApplicationRegistrationAvailabilityDocument,
    variables: { applicationRegistrationId: APP_ID },
  },
  result: {
    data: {
      findApplicationRegistrationAvailability: {
        __typename: 'ApplicationRegistrationAccess',
        applicationRegistrationId: APP_ID,
        availability,
      },
    },
  },
});

const grantsMock = (isGranted: boolean): MockedResponse => ({
  request: {
    query: FindApplicationRegistrationGrantsDocument,
    variables: { applicationRegistrationId: APP_ID },
  },
  result: {
    data: {
      findApplicationRegistrationGrants: isGranted
        ? [
            {
              __typename: 'ApplicationRegistrationGrant',
              id: '20202020-0000-4000-8000-000000000004',
              workspaceId: WORKSPACE_ID,
              workspaceName: 'Acme',
              workspaceSubdomain: 'acme',
              grantedByUserId: ADMIN_ID,
              createdAt: '2026-01-15T10:00:00.000Z',
            },
          ]
        : [],
    },
  },
});

const serverAdminsMock: MockedResponse = {
  request: { query: GetServerAdminsDocument },
  result: {
    data: {
      getServerAdmins: [
        {
          __typename: 'ServerAdmin',
          id: ADMIN_ID,
          email: 'ada@betty.test',
          firstName: 'Ada',
          lastName: 'Lovelace',
          canAccessFullAdminPanel: true,
          canImpersonate: true,
        },
      ],
    },
  },
};

const renderAccess = (mocks: MockedResponse[]) =>
  render(
    <MockedProvider mocks={mocks}>
      <JotaiProvider store={jotaiStore}>
        <I18nProvider i18n={i18n}>
          <SettingsAdminApplicationRegistrationAccess
            registration={{
              id: APP_ID,
              sourceType: ApplicationRegistrationSourceType.TARBALL,
            }}
          />
        </I18nProvider>
      </JotaiProvider>
    </MockedProvider>,
  );

const setCurrentUser = (user: Partial<CurrentUser>) =>
  jotaiStore.set(currentUserState.atom, user as CurrentUser);

describe('SettingsAdminApplicationRegistrationAccess', () => {
  beforeEach(() => {
    resetJotaiStore();
    setCurrentUser({ canAccessFullAdminPanel: true, canImpersonate: true });
  });

  it('saves the chosen availability and shows the saved state', async () => {
    renderAccess([
      availabilityMock(ApplicationRegistrationAvailability.ALL),
      grantsMock(false),
      serverAdminsMock,
      {
        request: {
          query: SetApplicationRegistrationAvailabilityDocument,
          variables: {
            applicationRegistrationId: APP_ID,
            availability: ApplicationRegistrationAvailability.GRANTED,
          },
        },
        result: {
          data: {
            setApplicationRegistrationAvailability: {
              __typename: 'ApplicationRegistrationAccess',
              applicationRegistrationId: APP_ID,
              availability: ApplicationRegistrationAvailability.GRANTED,
            },
          },
        },
      },
      availabilityMock(ApplicationRegistrationAvailability.GRANTED),
    ]);

    await userEvent.click(await screen.findByText('All clients'));
    await userEvent.click(await screen.findByText('Only enabled clients'));

    expect(
      await screen.findByText('Only these clients can install the app.'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(mockEnqueueToast).toHaveBeenCalledWith({
        status: 'success',
        children: 'Availability saved',
      }),
    );
  });

  it('grants a client found by search and lists who enabled it', async () => {
    renderAccess([
      availabilityMock(ApplicationRegistrationAvailability.GRANTED),
      grantsMock(false),
      serverAdminsMock,
      {
        request: {
          query: AdminPanelTopWorkspacesDocument,
          variables: { searchTerm: 'acme' },
        },
        result: {
          data: {
            adminPanelTopWorkspaces: [
              {
                __typename: 'AdminPanelTopWorkspace',
                id: WORKSPACE_ID,
                logoUrl: null,
                name: 'Acme',
                totalUsers: 3,
                subdomain: 'acme',
              },
            ],
          },
        },
      },
      {
        request: {
          query: GrantApplicationRegistrationToWorkspaceDocument,
          variables: {
            applicationRegistrationId: APP_ID,
            workspaceId: WORKSPACE_ID,
          },
        },
        result: {
          data: {
            grantApplicationRegistrationToWorkspace: {
              __typename: 'ApplicationRegistrationGrant',
              id: '20202020-0000-4000-8000-000000000004',
              workspaceId: WORKSPACE_ID,
            },
          },
        },
      },
      grantsMock(true),
    ]);

    expect(
      await screen.findByText('No client is enabled yet.'),
    ).toBeInTheDocument();

    await userEvent.type(
      screen.getByLabelText('Search a client by name or subdomain'),
      'acme',
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Enable Acme' }),
    );

    expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Acme is enabled' }),
    ).toBeDisabled();
  });

  it('warns that installed copies stay before removing a client', async () => {
    renderAccess([
      availabilityMock(ApplicationRegistrationAvailability.GRANTED),
      grantsMock(true),
      serverAdminsMock,
      {
        request: {
          query: RevokeApplicationRegistrationFromWorkspaceDocument,
          variables: {
            applicationRegistrationId: APP_ID,
            workspaceId: WORKSPACE_ID,
          },
        },
        result: {
          data: { revokeApplicationRegistrationFromWorkspace: true },
        },
      },
      grantsMock(false),
    ]);

    await userEvent.click(
      await screen.findByRole('button', { name: 'Remove Acme' }),
    );

    const dialog = await screen.findByRole('dialog');

    expect(
      within(dialog).getByText(
        'Acme will no longer be enabled for this app. Copies already installed stay: nothing is uninstalled.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Remove' }),
    );

    expect(
      await screen.findByText('No client is enabled yet.'),
    ).toBeInTheDocument();
  });

  it('renders nothing for a user without full admin access', () => {
    setCurrentUser({ canAccessFullAdminPanel: false, canImpersonate: true });

    renderAccess([]);

    expect(screen.queryByText('Who can install it')).not.toBeInTheDocument();
    expect(screen.queryByText('Enabled clients')).not.toBeInTheDocument();
  });
});
