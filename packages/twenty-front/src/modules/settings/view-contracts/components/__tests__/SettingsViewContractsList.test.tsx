import { type MockedResponse } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider as JotaiProvider } from 'jotai';
import { MemoryRouter } from 'react-router-dom';
import { SOURCE_LOCALE } from 'twenty-shared/translations';

import { currentWorkspaceMembersState } from '@/auth/states/currentWorkspaceMembersState';
import { SettingsViewContractsList } from '@/settings/view-contracts/components/SettingsViewContractsList';
import { viewContractDialogState } from '@/views/view-contract/states/viewContractDialogState';
import {
  jotaiStore,
  resetJotaiStore,
} from '@/ui/utilities/state/jotai/jotaiStore';
import {
  ViewContractArchiveReason,
  ViewContractsDocument,
  type ViewContractsQuery,
  ViewContractStatus,
  ViewContractStatusFilter,
  ViewType,
} from '~/generated-metadata/graphql';
import { getTestEnrichedObjectMetadataItemsMock } from '~/testing/utils/getTestEnrichedObjectMetadataItemsMock';
import { setTestObjectMetadataItemsInMetadataStore } from '~/testing/utils/setTestObjectMetadataItemsInMetadataStore';

i18n.load({ [SOURCE_LOCALE]: {} });
i18n.activate(SOURCE_LOCALE);

const objectMetadataItems = getTestEnrichedObjectMetadataItemsMock();
const opportunity = objectMetadataItems.find(
  ({ nameSingular }) => nameSingular === 'opportunity',
)!;

type TeamViewContract = ViewContractsQuery['viewContracts'][number];

const buildRow = (
  id: string,
  status: ViewContractStatus | null,
  type = ViewType.TABLE,
  archiveReason: ViewContractArchiveReason | null = null,
): TeamViewContract => ({
  __typename: 'TeamViewContract',
  view: {
    __typename: 'View',
    id,
    name: `View ${id}`,
    type,
    objectMetadataId: opportunity.id,
  },
  contract:
    status === null
      ? null
      : {
          __typename: 'ViewContract',
          viewId: id,
          status,
          statusChangedAt: '2026-12-22T04:00:00.000Z',
          ownerWorkspaceMemberId: 'member-id',
          lastDataChangeAt: null,
          lastReviewedAt: '2026-12-20T10:00:00.000Z',
        },
  archiveReason,
});

const validRow = buildRow('valid', ViewContractStatus.VALID);
const incompleteRow = buildRow('incomplete', ViewContractStatus.INCOMPLETE);

const buildMock = (
  viewContracts: TeamViewContract[],
  status?: ViewContractStatusFilter,
): MockedResponse => ({
  request: {
    query: ViewContractsDocument,
    variables: { status, objectMetadataId: undefined },
  },
  result: { data: { viewContracts } },
});

const renderList = (mocks: MockedResponse[]) => {
  resetJotaiStore();
  setTestObjectMetadataItemsInMetadataStore(jotaiStore, objectMetadataItems);
  jotaiStore.set(currentWorkspaceMembersState.atom, [
    {
      __typename: 'WorkspaceMember',
      id: 'member-id',
      name: { __typename: 'FullName', firstName: 'Tim', lastName: 'Apple' },
      userEmail: 'tim@example.com',
    } as never,
  ]);

  render(
    <JotaiProvider store={jotaiStore}>
      <I18nProvider i18n={i18n}>
        <MemoryRouter>
          <MockedProvider mocks={mocks}>
            <SettingsViewContractsList />
          </MockedProvider>
        </MemoryRouter>
      </I18nProvider>
    </JotaiProvider>,
  );
};

describe('SettingsViewContractsList', () => {
  it('shows only the incomplete view, with its owner and link, once filtered', async () => {
    renderList([
      buildMock([validRow, incompleteRow]),
      buildMock([incompleteRow], ViewContractStatusFilter.INCOMPLETE),
    ]);

    expect(
      await screen.findByRole('link', { name: 'View valid' }),
    ).toBeVisible();

    await userEvent.click(screen.getByText('Any status'));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByText('Incomplete'),
    );

    expect(
      await screen.findByRole('link', { name: 'View incomplete' }),
    ).toHaveAttribute('href', '/objects/opportunities?viewId=incomplete');
    expect(screen.getByText('Tim Apple')).toBeVisible();
    expect(screen.queryByText('View valid')).not.toBeInTheDocument();
  });

  it('marks a missing contract and missing dates, and leaves out the views behind widgets', async () => {
    renderList([
      buildMock([
        buildRow('bare', null),
        buildRow('widget', null, ViewType.TABLE_WIDGET),
      ]),
    ]);

    expect(await screen.findByText('No contract')).toBeVisible();
    expect(screen.getAllByText('—')).toHaveLength(3);
    expect(screen.queryByText('View widget')).not.toBeInTheDocument();
  });

  it('lists an archived view apart, with its reason, and restores it from the contract form', async () => {
    renderList([
      buildMock([
        validRow,
        buildRow(
          'old',
          ViewContractStatus.ARCHIVED,
          ViewType.TABLE,
          ViewContractArchiveReason.EXPIRED,
        ),
      ]),
    ]);

    expect(await screen.findByText('Archived views')).toBeVisible();
    expect(screen.getByRole('link', { name: 'View old' })).toBeVisible();
    expect(screen.getByText('Archived')).toBeVisible();
    expect(screen.getByText('Expired')).toBeVisible();

    await userEvent.click(
      screen.getByRole('button', { name: 'Restore View old' }),
    );

    expect(jotaiStore.get(viewContractDialogState.atom)).toEqual({
      viewId: 'old',
      shouldPublish: true,
    });
  });

  it('says there are no team views', async () => {
    renderList([buildMock([])]);

    expect(
      await screen.findByText('There are no team views yet'),
    ).toBeVisible();
  });

  it('says it when the contracts could not be loaded', async () => {
    renderList([
      {
        request: {
          query: ViewContractsDocument,
          variables: { status: undefined, objectMetadataId: undefined },
        },
        error: new Error('offline'),
      },
    ]);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The contracts could not be loaded',
    );
    expect(
      screen.queryByText('There are no team views yet'),
    ).not.toBeInTheDocument();
  });
});
