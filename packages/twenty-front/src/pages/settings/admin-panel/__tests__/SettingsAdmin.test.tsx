import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { render, screen } from '@testing-library/react';
import { Provider as JotaiProvider } from 'jotai';
import { type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { SOURCE_LOCALE } from 'twenty-shared/translations';

import {
  type CurrentUser,
  currentUserState,
} from '@/auth/states/currentUserState';
import {
  jotaiStore,
  resetJotaiStore,
} from '@/ui/utilities/state/jotai/jotaiStore';
import { SettingsAdmin } from '~/pages/settings/admin-panel/SettingsAdmin';
import { dynamicActivate } from '~/utils/i18n/dynamicActivate';

jest.mock('@/settings/components/layout/SettingsPageLayout', () => ({
  SettingsPageLayout: ({ children }: { children: ReactNode }) => children,
}));
jest.mock('@/settings/admin-panel/components/SettingsAdminTabContent', () => ({
  SettingsAdminTabContent: ({ activeTabId }: { activeTabId: string }) => (
    <div>Active tab: {activeTabId}</div>
  ),
}));

dynamicActivate(SOURCE_LOCALE);

const renderAdminAtAppsHash = (user: Partial<CurrentUser>) => {
  jotaiStore.set(currentUserState.atom, user as CurrentUser);

  render(
    <JotaiProvider store={jotaiStore}>
      <I18nProvider i18n={i18n}>
        <MemoryRouter initialEntries={['/settings/admin-panel#apps']}>
          <SettingsAdmin />
        </MemoryRouter>
      </I18nProvider>
    </JotaiProvider>,
  );
};

describe('SettingsAdmin', () => {
  beforeEach(() => {
    resetJotaiStore();
  });

  it('opens the apps tab from the url for a full admin', () => {
    renderAdminAtAppsHash({ canAccessFullAdminPanel: true });

    expect(screen.getByText('Active tab: apps')).toBeInTheDocument();
  });

  it('never opens the apps tab for a user without full admin access', () => {
    renderAdminAtAppsHash({
      canAccessFullAdminPanel: false,
      canImpersonate: true,
    });

    expect(screen.getByText('Active tab: general')).toBeInTheDocument();
  });
});
