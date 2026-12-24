import { type MockedResponse } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider as JotaiProvider } from 'jotai';
import { SOURCE_LOCALE } from 'twenty-shared/translations';
import { ToastProvider } from 'twenty-ui/components/feedback';

import { ViewContractDialog } from '@/views/view-contract/components/ViewContractDialog';
import { useOpenViewContractDialog } from '@/views/view-contract/hooks/useOpenViewContractDialog';
import { ViewContractFormDocument } from '~/generated-metadata/graphql';

i18n.load({ [SOURCE_LOCALE]: {} });
i18n.activate(SOURCE_LOCALE);

const OpenButton = () => {
  const { openViewContractDialog } = useOpenViewContractDialog();

  return (
    <button onClick={() => openViewContractDialog({ viewId: 'view-id' })}>
      Open
    </button>
  );
};

const openDialog = async (outcome: Omit<MockedResponse, 'request'>) => {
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
            <OpenButton />
            <ViewContractDialog />
          </ToastProvider>
        </MockedProvider>
      </I18nProvider>
    </JotaiProvider>,
  );

  await userEvent.click(screen.getByRole('button', { name: 'Open' }));
};

const closeDialog = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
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
});
