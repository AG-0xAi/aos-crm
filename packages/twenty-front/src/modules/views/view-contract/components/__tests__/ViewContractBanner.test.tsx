import { type MockedResponse } from '@apollo/client/testing';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PermissionFlagType } from 'twenty-shared/constants';
import { SOURCE_LOCALE } from 'twenty-shared/translations';

import { currentUserWorkspaceState } from '@/auth/states/currentUserWorkspaceState';
import { jotaiStore } from '@/ui/utilities/state/jotai/jotaiStore';
import { ViewContractBanner } from '@/views/view-contract/components/ViewContractBanner';
import { viewContractDialogState } from '@/views/view-contract/states/viewContractDialogState';
import {
  ViewContractBannerDocument,
  type ViewContractBannerQuery,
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

const buildBanner = (
  status: ViewContractStatus,
  overrides: Partial<
    NonNullable<ViewContractBannerQuery['viewContractBanner']>
  > = {},
) => ({
  __typename: 'ViewContractBanner' as const,
  status,
  daysWithoutDataChanges: 9,
  missingEventNames: [] as string[],
  ownerName: 'Tim Apple',
  isOwnedByCurrentMember: false,
  statusKey: 'first-period',
  ...overrides,
});

const renderBanner = ({
  banner,
  visibility = ViewVisibility.WORKSPACE,
  permissionFlags = [PermissionFlagType.VIEWS],
}: {
  banner: ReturnType<typeof buildBanner> | null;
  visibility?: ViewVisibility;
  permissionFlags?: PermissionFlagType[];
}) => {
  const bannerResult = jest.fn(() => ({
    data: { viewContractBanner: banner },
  }));
  const Wrapper = getJestMetadataAndApolloMocksAndCommandMenuWrapper({
    apolloMocks: [
      {
        request: {
          query: ViewContractBannerDocument,
          variables: { viewId: view.id },
        },
        result: bannerResult,
      },
    ],
    componentInstanceId: 'instanceId',
    contextStoreCurrentObjectMetadataNameSingular: 'company',
    contextStoreCurrentViewId: view.id,
    onInitializeJotaiStore: (store) => {
      setTestViewsInMetadataStore(store, [{ ...view, visibility }]);
      store.set(currentUserWorkspaceState.atom, {
        ...mockedUserData.currentUserWorkspace,
        permissionFlags,
      });
    },
  });

  return {
    bannerResult,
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
    renderBanner({ banner: buildBanner(ViewContractStatus.STALE) });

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

  it('shows to a member without the VIEWS permission, without the contract link', async () => {
    renderBanner({
      banner: buildBanner(ViewContractStatus.STALE),
      permissionFlags: [],
    });

    expect(await screen.findByRole('status')).toHaveTextContent(
      'This view has not been updated for 9 days',
    );
    expect(screen.getByText('Owner: Tim Apple')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Hide' })).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'View contract' }),
    ).not.toBeInTheDocument();
  });

  it('gives no contract link to an owner without the VIEWS permission, since the form needs it', async () => {
    renderBanner({
      banner: buildBanner(ViewContractStatus.STALE, {
        isOwnedByCurrentMember: true,
      }),
      permissionFlags: [],
    });

    expect(await screen.findByRole('status')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'View contract' }),
    ).not.toBeInTheDocument();
  });

  it('names the events without an active trigger in plain words', async () => {
    renderBanner({
      banner: buildBanner(ViewContractStatus.INCOMPLETE, {
        missingEventNames: ['proposal sent', 'opportunity.deleted'],
      }),
    });

    expect(
      await screen.findByText(
        'No active trigger when: proposal sent, Opportunity: a record is deleted',
      ),
    ).toBeVisible();
    expect(
      screen.getByText('Some events of this view have no active trigger'),
    ).toBeVisible();
    expect(screen.getByText('Owner: Tim Apple')).toBeVisible();
  });

  it('says the contract is incomplete when no event is missing a trigger', async () => {
    renderBanner({ banner: buildBanner(ViewContractStatus.INCOMPLETE) });

    expect(
      await screen.findByText('The contract of this view is incomplete'),
    ).toBeVisible();
  });

  it('stays hidden until the status changes', async () => {
    const staleBanner = buildBanner(ViewContractStatus.STALE);
    const first = renderBanner({ banner: staleBanner });

    await userEvent.click(await screen.findByRole('button', { name: 'Hide' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    first.unmount();

    const second = renderBanner({ banner: staleBanner });

    await waitFor(() => expect(second.bannerResult).toHaveBeenCalled());
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    second.unmount();

    renderBanner({
      banner: buildBanner(ViewContractStatus.STALE, {
        statusKey: 'second-period',
      }),
    });

    expect(await screen.findByRole('status')).toBeVisible();
  });

  it('shows nothing when the server has no banner for the view', async () => {
    const { bannerResult } = renderBanner({ banner: null });

    await waitFor(() => expect(bannerResult).toHaveBeenCalled());
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('does not ask for the banner of a personal view', () => {
    const { bannerResult } = renderBanner({
      banner: buildBanner(ViewContractStatus.STALE),
      visibility: ViewVisibility.UNLISTED,
    });

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(bannerResult).not.toHaveBeenCalled();
  });
});
