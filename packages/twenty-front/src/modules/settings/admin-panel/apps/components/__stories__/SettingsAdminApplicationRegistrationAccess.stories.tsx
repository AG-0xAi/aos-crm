import { currentUserState } from '@/auth/states/currentUserState';
import { ApolloAdminClientContext } from '@/settings/admin-panel/apollo/contexts/ApolloAdminClientContext';
import { SettingsAdminApplicationRegistrationAccess } from '@/settings/admin-panel/apps/components/SettingsAdminApplicationRegistrationAccess';
import { jotaiStore } from '@/ui/utilities/state/jotai/jotaiStore';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import { graphql, HttpResponse } from 'msw';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { ApplicationRegistrationAvailability } from '~/generated-admin/graphql';
import { ApplicationRegistrationSourceType } from '~/generated-metadata/graphql';
import { ComponentWithRouterDecorator } from '~/testing/decorators/ComponentWithRouterDecorator';
import { ToastDecorator } from '~/testing/decorators/ToastDecorator';
import { mockedApolloClient } from '~/testing/mockedApolloClient';
import { mockedUserData } from '~/testing/mock-data/users';

const APP_ID = '20202020-0000-4000-8000-000000000001';
const ADMIN_ID = '20202020-0000-4000-8000-000000000002';

const buildGrant = (index: number, name: string) => ({
  __typename: 'ApplicationRegistrationGrant',
  id: `20202020-0000-4000-8000-00000000001${index}`,
  workspaceId: `20202020-0000-4000-8000-00000000002${index}`,
  workspaceName: name,
  workspaceSubdomain: name.toLowerCase(),
  grantedByUserId: ADMIN_ID,
  createdAt: '2026-01-15T10:00:00.000Z',
});

const meta: Meta<typeof SettingsAdminApplicationRegistrationAccess> = {
  title:
    'Modules/Settings/AdminPanel/Apps/SettingsAdminApplicationRegistrationAccess',
  component: SettingsAdminApplicationRegistrationAccess,
  args: {
    registration: {
      id: APP_ID,
      sourceType: ApplicationRegistrationSourceType.TARBALL,
    },
  },
  decorators: [
    (Story) => (
      <ApolloAdminClientContext.Provider value={mockedApolloClient}>
        <Story />
      </ApolloAdminClientContext.Provider>
    ),
    ToastDecorator,
    ComponentWithRouterDecorator,
  ],
  beforeEach: async () => {
    await mockedApolloClient.clearStore();
    jotaiStore.set(currentUserState.atom, {
      ...mockedUserData,
      canAccessFullAdminPanel: true,
      canImpersonate: true,
    });
  },
  parameters: {
    msw: {
      handlers: [
        graphql.query('FindApplicationRegistrationAvailability', () =>
          HttpResponse.json({
            data: {
              findApplicationRegistrationAvailability: {
                __typename: 'ApplicationRegistrationAccess',
                applicationRegistrationId: APP_ID,
                availability: ApplicationRegistrationAvailability.GRANTED,
              },
            },
          }),
        ),
        graphql.query('FindApplicationRegistrationGrants', () =>
          HttpResponse.json({
            data: {
              findApplicationRegistrationGrants: [
                buildGrant(1, 'Acme'),
                buildGrant(2, 'Globex'),
              ],
            },
          }),
        ),
        graphql.query('GetServerAdmins', () =>
          HttpResponse.json({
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
          }),
        ),
      ],
    },
  },
};

export default meta;
type Story = StoryObj<typeof SettingsAdminApplicationRegistrationAccess>;

export const GrantedWithTwoClients: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    expect(await canvas.findByText('Only enabled clients')).toBeVisible();
    expect(
      await canvas.findByRole('button', { name: 'Remove Globex' }),
    ).toBeVisible();

    await userEvent.click(canvas.getByRole('button', { name: 'Remove Acme' }));

    const dialog = await body.findByRole('dialog', { name: 'Remove client' });

    expect(dialog).toHaveTextContent('Copies already installed stay');

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    );
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
  },
};
