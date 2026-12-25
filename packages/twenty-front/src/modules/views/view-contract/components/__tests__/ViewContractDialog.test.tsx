import { type MockedResponse } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider as JotaiProvider } from 'jotai';
import { type ReactNode } from 'react';
import { SOURCE_LOCALE } from 'twenty-shared/translations';
import { ToastProvider } from 'twenty-ui/components/feedback';

import { Dropdown } from '@/ui/layout/dropdown/components/Dropdown';
import { useCloseDropdown } from '@/ui/layout/dropdown/hooks/useCloseDropdown';
import { focusStackState } from '@/ui/utilities/focus/states/focusStackState';
import { jotaiStore } from '@/ui/utilities/state/jotai/jotaiStore';
import { ViewContractDialog } from '@/views/view-contract/components/ViewContractDialog';
import { useOpenViewContractDialog } from '@/views/view-contract/hooks/useOpenViewContractDialog';
import { ViewContractFormDocument } from '~/generated-metadata/graphql';
import { getJestMetadataAndApolloMocksWrapper } from '~/testing/jest/getJestMetadataAndApolloMocksWrapper';
import { mockedViews } from '~/testing/mock-data/generated/metadata/views/mock-views-data';
import { setTestViewsInMetadataStore } from '~/testing/utils/setTestViewsInMetadataStore';

i18n.load({ [SOURCE_LOCALE]: {} });
i18n.activate(SOURCE_LOCALE);

const OpenButton = ({ viewId = 'view-id' }: { viewId?: string }) => {
  const { openViewContractDialog } = useOpenViewContractDialog();

  return (
    <button onClick={() => openViewContractDialog({ viewId })}>Open</button>
  );
};

const renderDialog = (
  opener: ReactNode,
  outcome: Omit<MockedResponse, 'request'>,
) => {
  render(
    <JotaiProvider>
      <I18nProvider i18n={i18n}>
        <MockedProvider
          mocks={[
            {
              request: {
                query: ViewContractFormDocument,
                variables: { viewId: 'view-id' },
              },
              ...outcome,
            },
          ]}
        >
          <ToastProvider>
            {opener}
            <ViewContractDialog />
          </ToastProvider>
        </MockedProvider>
      </I18nProvider>
    </JotaiProvider>,
  );
};

const openDialog = async (outcome: Omit<MockedResponse, 'request'>) => {
  renderDialog(<OpenButton />, outcome);

  await userEvent.click(screen.getByRole('button', { name: 'Open' }));
};

const expectClosedWithFocusOn = async (openerName: string) => {
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  await waitFor(() =>
    expect(screen.getByRole('button', { name: openerName })).toHaveFocus(),
  );
};

const closeDialog = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  await expectClosedWithFocusOn('Open');
};

const ContractMenuItem = () => {
  const { closeDropdown } = useCloseDropdown();
  const { openViewContractDialog } = useOpenViewContractDialog();

  return (
    <button
      onClick={() => {
        closeDropdown();
        openViewContractDialog({
          viewId: 'view-id',
          openerDropdownId: 'view-options',
        });
      }}
    >
      Contract
    </button>
  );
};

describe('ViewContractDialog', () => {
  it('can be closed when the contract could not be loaded', async () => {
    await openDialog({ error: new Error('offline') });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The contract could not be loaded',
    );

    await closeDialog();
  });

  it('can be closed while the contract is loading', async () => {
    await openDialog({ delay: Infinity, result: { data: {} } });

    expect(screen.getByRole('dialog')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await closeDialog();
  });

  it('closes with Escape and gives the focus back to the button that opened it', async () => {
    await openDialog({ delay: Infinity, result: { data: {} } });

    expect(screen.getByRole('dialog')).toBeVisible();
    await userEvent.keyboard('{Escape}');

    await expectClosedWithFocusOn('Open');
  });

  it('stays open when the press is outside, so what was written is not lost', async () => {
    await openDialog({ delay: Infinity, result: { data: {} } });

    await userEvent.click(screen.getByTestId('dialog-viewport'));

    expect(screen.getByRole('dialog')).toBeVisible();
  });

  it.each(['Escape', 'the close button'])(
    'gives the focus back to the menu button when its menu opened it, with %s',
    async (closeWith) => {
      renderDialog(
        <Dropdown
          dropdownId="view-options"
          clickableComponent={<button>Options</button>}
          dropdownComponents={<ContractMenuItem />}
        />,
        { delay: Infinity, result: { data: {} } },
      );

      await userEvent.click(screen.getByText('Options'));
      await userEvent.click(screen.getByRole('button', { name: 'Contract' }));

      expect(screen.getByRole('dialog')).toBeVisible();
      expect(screen.queryByText('Contract')).not.toBeInTheDocument();

      await (closeWith === 'Escape'
        ? userEvent.keyboard('{Escape}')
        : userEvent.click(screen.getByRole('button', { name: 'Close' })));

      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      );
      await waitFor(() => expect(screen.getByText('Options')).toHaveFocus());
    },
  );

  it.each(['What is this view for?', 'Expires on (optional)'])(
    'closes with one Escape from the field "%s"',
    async (label) => {
      const view = mockedViews[0];
      const Wrapper = getJestMetadataAndApolloMocksWrapper({
        apolloMocks: [
          {
            request: {
              query: ViewContractFormDocument,
              variables: { viewId: view.id },
            },
            result: {
              data: { viewContract: null, viewContractResponsibleOptions: [] },
            },
          },
        ],
        onInitializeJotaiStore: (store) =>
          setTestViewsInMetadataStore(store, [view]),
      });

      render(
        <I18nProvider i18n={i18n}>
          <Wrapper>
            <OpenButton viewId={view.id} />
            <ViewContractDialog />
          </Wrapper>
        </I18nProvider>,
      );

      await userEvent.click(screen.getByRole('button', { name: 'Open' }));
      await userEvent.click(await screen.findByLabelText(label));
      await userEvent.keyboard('{Escape}');

      await expectClosedWithFocusOn('Open');
      expect(jotaiStore.get(focusStackState.atom)).toEqual([]);
    },
  );
});
