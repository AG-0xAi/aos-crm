import { MockedProvider } from '@apollo/client/testing/react';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { render, screen } from '@testing-library/react';
import { Provider as JotaiProvider } from 'jotai';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { SOURCE_LOCALE } from 'twenty-shared/translations';
import { SettingsPath } from 'twenty-shared/types';
import { getSettingsPath } from 'twenty-shared/utils';

import {
  type CurrentUser,
  currentUserState,
} from '@/auth/states/currentUserState';
import {
  jotaiStore,
  resetJotaiStore,
} from '@/ui/utilities/state/jotai/jotaiStore';
import { SettingsAdminApplicationRegistrationDetail } from '~/pages/settings/admin-panel/SettingsAdminApplicationRegistrationDetail';
import { dynamicActivate } from '~/utils/i18n/dynamicActivate';

dynamicActivate(SOURCE_LOCALE);

describe('SettingsAdminApplicationRegistrationDetail', () => {
  beforeEach(() => {
    resetJotaiStore();
  });

  it('redirects a user without full admin access away from the app detail', () => {
    jotaiStore.set(currentUserState.atom, {
      canAccessFullAdminPanel: false,
      canImpersonate: true,
    } as CurrentUser);

    render(
      <MockedProvider mocks={[]}>
        <JotaiProvider store={jotaiStore}>
          <I18nProvider i18n={i18n}>
            <MemoryRouter initialEntries={['/app']}>
              <Routes>
                <Route
                  path="/app"
                  element={<SettingsAdminApplicationRegistrationDetail />}
                />
                <Route
                  path={getSettingsPath(SettingsPath.ProfilePage)}
                  element={<div>Profile page</div>}
                />
              </Routes>
            </MemoryRouter>
          </I18nProvider>
        </JotaiProvider>
      </MockedProvider>,
    );

    expect(screen.getByText('Profile page')).toBeInTheDocument();
  });
});
