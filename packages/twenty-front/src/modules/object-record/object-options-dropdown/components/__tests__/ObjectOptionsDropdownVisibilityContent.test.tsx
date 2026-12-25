import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider as JotaiProvider } from 'jotai';
import { MemoryRouter } from 'react-router-dom';
import { SOURCE_LOCALE } from 'twenty-shared/translations';
import { ToastProvider } from 'twenty-ui/components/feedback';

import { ObjectOptionsDropdownVisibilityContent } from '@/object-record/object-options-dropdown/components/ObjectOptionsDropdownVisibilityContent';
import { ViewVisibility } from '~/generated-metadata/graphql';

i18n.load({ [SOURCE_LOCALE]: {} });
i18n.activate(SOURCE_LOCALE);

const mockOpenViewContractDialog = jest.fn();
const mockUpdateCurrentView = jest.fn();
const mockCurrentView = jest.fn();

jest.mock(
  '@/object-record/object-options-dropdown/hooks/useObjectOptionsDropdown',
  () => ({
    useObjectOptionsDropdown: () => ({
      dropdownId: 'options',
      resetContent: jest.fn(),
      closeDropdown: jest.fn(),
    }),
  }),
);
jest.mock('@/settings/roles/hooks/useHasPermissionFlag', () => ({
  useHasPermissionFlag: () => true,
}));
jest.mock('@/views/hooks/useCanPersistViewChanges', () => ({
  useCanPersistViewChanges: () => ({ canPersistChanges: true }),
}));
jest.mock('@/views/hooks/useGetCurrentViewOnly', () => ({
  useGetCurrentViewOnly: () => ({ currentView: mockCurrentView() }),
}));
jest.mock('@/views/hooks/useUpdateCurrentView', () => ({
  useUpdateCurrentView: () => ({ updateCurrentView: mockUpdateCurrentView }),
}));
jest.mock('@/views/view-contract/hooks/useOpenViewContractDialog', () => ({
  useOpenViewContractDialog: () => ({
    openViewContractDialog: mockOpenViewContractDialog,
  }),
}));

const renderContent = (visibility: ViewVisibility) => {
  mockCurrentView.mockReturnValue({ id: 'view-id', visibility });

  render(
    <JotaiProvider>
      <I18nProvider i18n={i18n}>
        <ToastProvider>
          <MemoryRouter>
            <ObjectOptionsDropdownVisibilityContent />
          </MemoryRouter>
        </ToastProvider>
      </I18nProvider>
    </JotaiProvider>,
  );
};

describe('ObjectOptionsDropdownVisibilityContent', () => {
  beforeEach(() => jest.clearAllMocks());

  it('asks for the contract instead of sharing the view directly', async () => {
    renderContent(ViewVisibility.UNLISTED);

    await userEvent.click(screen.getByRole('option', { name: /Team/ }));

    expect(mockOpenViewContractDialog).toHaveBeenCalledWith({
      viewId: 'view-id',
      shouldPublish: true,
      openerDropdownId: 'options',
    });
    expect(mockUpdateCurrentView).not.toHaveBeenCalled();
  });

  it('never asks for a contract when the view becomes personal', async () => {
    renderContent(ViewVisibility.WORKSPACE);

    await userEvent.click(screen.getByRole('option', { name: /Unlisted/ }));

    expect(mockUpdateCurrentView).toHaveBeenCalledWith({
      visibility: ViewVisibility.UNLISTED,
    });
    expect(mockOpenViewContractDialog).not.toHaveBeenCalled();
  });
});
