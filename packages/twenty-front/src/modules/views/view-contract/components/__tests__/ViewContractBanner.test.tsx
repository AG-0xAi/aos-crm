import { type MockedResponse } from '@apollo/client/testing';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PermissionFlagType } from 'twenty-shared/constants';
import { SOURCE_LOCALE } from 'twenty-shared/translations';

import { currentUserWorkspaceState } from '@/auth/states/currentUserWorkspaceState';
import { currentWorkspaceMembersState } from '@/auth/states/currentWorkspaceMembersState';
import { jotaiStore } from '@/ui/utilities/state/jotai/jotaiStore';
import { ViewContractBanner } from '@/views/view-contract/components/ViewContractBanner';
import { viewContractDialogState } from '@/views/view-contract/states/viewContractDialogState';
import {
  ViewContractBannerDocument,
  ViewContractMissingTriggersDocument,
  ViewContractStatus,
  ViewVisibility,
} from '~/generated-metadata/graphql';
import { getJestMetadataAndApolloMocksAndCommandMenuWrapper } from '~/testing/jest/getJestMetadataAndApolloMocksAndCommandMenuWrapper';
import { mockedViews } from '~/testing/mock-data/generated/metadata/views/mock-views-data';
import { mockedUserData } from '~/testing/mock-data/users';
import { getMockObjectMetadataItemOrThrow } from '~/testing/utils/getMockObjectMetadataItemOrThrow';
import { setTestViewsInMetadataStore } from '~/testing/utils/setTestViewsInMetadataStore';

i18n.load({ [SOURCE_LOCALE]: {} });
i18n.activate(SOURCE_LOCALE);

const companyId = getMockObjectMetadataItemOrThrow('company').id;
const view = mockedViews.find(
  ({ objectMetadataId }) => objectMetadataId === companyId,
)!;

const NINE_DAYS_AGO = new Date(
  Date.now() - 9 * 24 * 60 * 60 * 1000 - 60000,
).toISOString();

const buildContract = (
  status: ViewContractStatus,
  statusChangedAt = '2026-12-20T04:00:00.000Z',
) => ({
  __typename: 'ViewContract' as const,
  viewId: view.id,
  status,
  statusChangedAt,
  events: [
    {
      __typename: 'ViewContractEvent' as const,
      eventName: 'proposal sent',
      fieldNames: ['name'],
      responsible: null,
    },
  ],
  ownerWorkspaceMemberId: 'member-id',
  lastDataChangeAt: NINE_DAYS_AGO,
});

const renderBanner = ({
  contract,
  visibility = ViewVisibility.WORKSPACE,
  mocks = [],
}: {
  contract: ReturnType<typeof buildContract> | null;
  visibility?: ViewVisibility;
  mocks?: MockedResponse[];
}) => {
  const contractResult = jest.fn(() => ({ data: { viewContract: contract } }));
  const Wrapper = getJestMetadataAndApolloMocksAndCommandMenuWrapper({
    apolloMocks: [
      {
        request: {
          query: ViewContractBannerDocument,
          variables: { viewId: view.id },
        },
        result: contractResult,
      },
      ...mocks,
    ],
    componentInstanceId: 'instanceId',
    contextStoreCurrentObjectMetadataNameSingular: 'company',
    contextStoreCurrentViewId: view.id,
    onInitializeJotaiStore: (store) => {
      setTestViewsInMetadataStore(store, [{ ...view, visibility }]);
      store.set(currentUserWorkspaceState.atom, {
        ...mockedUserData.currentUserWorkspace,
        permissionFlags: [PermissionFlagType.VIEWS],
      });
      store.set(currentWorkspaceMembersState.atom, [
        {
          __typename: 'WorkspaceMember',
          id: 'member-id',
          name: { __typename: 'FullName', firstName: 'Tim', lastName: 'Apple' },
          userEmail: 'tim@example.com',
        } as never,
      ]);
    },
  });

  return {
    contractResult,
    ...render(
      <I18nProvider i18n={i18n}>
        <Wrapper>
          <ViewContractBanner />
        </Wrapper>
      </I18nProvider>,
    ),
  };
};

describe('ViewContractBanner', () => {
  beforeEach(() => localStorage.clear());

  it('says how long a stale view has gone without changes, who owns it, and opens the contract', async () => {
    renderBanner({ contract: buildContract(ViewContractStatus.STALE) });

    expect(await screen.findByRole('status')).toHaveTextContent(
      'This view has not been updated for 9 days',
    );
    expect(screen.getByText('Owner: Tim Apple')).toBeVisible();

    await userEvent.click(
      screen.getByRole('button', { name: 'View contract' }),
    );

    expect(jotaiStore.get(viewContractDialogState.atom)).toEqual({
      viewId: view.id,
      shouldPublish: false,
    });
  });

  it('names the missing events of an incomplete view', async () => {
    renderBanner({
      contract: buildContract(ViewContractStatus.INCOMPLETE),
      mocks: [
        {
          request: {
            query: ViewContractMissingTriggersDocument,
            variables: {
              events: [{ eventName: 'proposal sent', fieldNames: ['name'] }],
            },
          },
          result: {
            data: { viewContractMissingTriggers: ['proposal sent'] },
          },
        },
      ],
    });

    expect(
      await screen.findByText('Missing events: proposal sent'),
    ).toBeVisible();
    expect(
      screen.getByText('Nobody is set to keep this view up to date'),
    ).toBeVisible();
    expect(screen.getByText('Owner: Tim Apple')).toBeVisible();
  });

  it('stays hidden until the status changes', async () => {
    const staleContract = buildContract(ViewContractStatus.STALE);
    const first = renderBanner({ contract: staleContract });

    await userEvent.click(await screen.findByRole('button', { name: 'Hide' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    first.unmount();

    const second = renderBanner({ contract: staleContract });

    await waitFor(() => expect(second.contractResult).toHaveBeenCalled());
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    second.unmount();

    renderBanner({
      contract: buildContract(
        ViewContractStatus.STALE,
        '2026-12-24T04:00:00.000Z',
      ),
    });

    expect(await screen.findByRole('status')).toBeVisible();
  });

  it.each([
    ['a valid contract', buildContract(ViewContractStatus.VALID)],
    ['no contract', null],
  ])('shows nothing for %s', async (_, contract) => {
    const { contractResult } = renderBanner({ contract });

    await waitFor(() => expect(contractResult).toHaveBeenCalled());
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('does not ask for the contract of a personal view', () => {
    const { contractResult } = renderBanner({
      contract: buildContract(ViewContractStatus.STALE),
      visibility: ViewVisibility.UNLISTED,
    });

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(contractResult).not.toHaveBeenCalled();
  });
});
