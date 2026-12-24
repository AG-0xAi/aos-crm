import { SettingsPageLayout } from '@/settings/components/layout/SettingsPageLayout';
import { SettingsPageContainer } from '@/settings/components/SettingsPageContainer';
import { SettingsViewContractsList } from '@/settings/view-contracts/components/SettingsViewContractsList';
import { useLingui } from '@lingui/react/macro';
import { SettingsPath } from 'twenty-shared/types';
import { getSettingsPath } from 'twenty-shared/utils';

export const SettingsViewContracts = () => {
  const { t } = useLingui();

  return (
    <SettingsPageLayout
      title={t`View contracts`}
      links={[
        {
          children: t`Workspace`,
          href: getSettingsPath(SettingsPath.General),
        },
        { children: t`View contracts` },
      ]}
    >
      <SettingsPageContainer>
        <SettingsViewContractsList />
      </SettingsPageContainer>
    </SettingsPageLayout>
  );
};
