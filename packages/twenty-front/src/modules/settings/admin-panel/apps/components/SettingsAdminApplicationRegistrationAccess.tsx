import { currentUserState } from '@/auth/states/currentUserState';
import { useApolloAdminClient } from '@/settings/admin-panel/apollo/hooks/useApolloAdminClient';
import { SettingsAdminApplicationRegistrationGrants } from '@/settings/admin-panel/apps/components/SettingsAdminApplicationRegistrationGrants';
import { getApplicationRegistrationAvailabilityLabel } from '@/settings/admin-panel/apps/utils/getApplicationRegistrationAvailabilityLabel';
import { SettingsEmptyPlaceholder } from '@/settings/components/SettingsEmptyPlaceholder';
import { SettingsSectionSkeletonLoader } from '@/settings/components/SettingsSectionSkeletonLoader';
import { Select } from '@/ui/input/components/Select';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { useMutation, useQuery } from '@apollo/client/react';
import { useLingui } from '@lingui/react/macro';
import { isDefined } from 'twenty-shared/utils';
import { useToast } from 'twenty-ui/components/feedback';
import { Section } from 'twenty-ui/components/layout';
import {
  ApplicationRegistrationAvailability,
  ApplicationRegistrationSourceType,
  FindApplicationRegistrationAvailabilityDocument,
  SetApplicationRegistrationAvailabilityDocument,
} from '~/generated-admin/graphql';
import { type ApplicationRegistration } from '~/generated-metadata/graphql';

type SettingsAdminApplicationRegistrationAccessProps = {
  registration: Pick<ApplicationRegistration, 'id' | 'sourceType'>;
};

export const SettingsAdminApplicationRegistrationAccess = ({
  registration,
}: SettingsAdminApplicationRegistrationAccessProps) => {
  const { t } = useLingui();
  const apolloAdminClient = useApolloAdminClient();
  const { enqueueToast } = useToast();
  const currentUser = useAtomStateValue(currentUserState);

  const canAccessFullAdminPanel = currentUser?.canAccessFullAdminPanel === true;
  // OAuth-only apps install no code, so the server rejects limiting them
  const isOAuthOnly =
    String(registration.sourceType) ===
    ApplicationRegistrationSourceType.OAUTH_ONLY;

  const { data, loading } = useQuery(
    FindApplicationRegistrationAvailabilityDocument,
    {
      client: apolloAdminClient,
      variables: { applicationRegistrationId: registration.id },
      skip: !canAccessFullAdminPanel || isOAuthOnly,
    },
  );

  const [setAvailability, { loading: isSaving }] = useMutation(
    SetApplicationRegistrationAvailabilityDocument,
    {
      client: apolloAdminClient,
      refetchQueries: [FindApplicationRegistrationAvailabilityDocument],
      awaitRefetchQueries: true,
    },
  );

  if (!canAccessFullAdminPanel) {
    return null;
  }

  const availability =
    data?.findApplicationRegistrationAvailability.availability;

  const handleChange = async (
    newAvailability: ApplicationRegistrationAvailability,
  ) => {
    if (newAvailability === availability) {
      return;
    }

    try {
      await setAvailability({
        variables: {
          applicationRegistrationId: registration.id,
          availability: newAvailability,
        },
      });
      enqueueToast({ status: 'success', children: t`Availability saved` });
    } catch {
      enqueueToast({
        status: 'error',
        children: t`The availability could not be saved.`,
      });
    }
  };

  const renderAvailability = () => {
    if (isOAuthOnly) {
      return (
        <SettingsEmptyPlaceholder>{t`This app only signs in with OAuth and installs nothing, so it cannot be limited to some clients.`}</SettingsEmptyPlaceholder>
      );
    }

    if (isDefined(availability)) {
      return (
        <Select
          dropdownId="settings-admin-app-availability"
          label={t`Availability`}
          value={availability}
          options={Object.values(ApplicationRegistrationAvailability).map(
            (value) => ({
              value,
              label: getApplicationRegistrationAvailabilityLabel(value),
            }),
          )}
          onChange={handleChange}
          disabled={isSaving}
        />
      );
    }

    if (loading) {
      return <SettingsSectionSkeletonLoader rowCount={1} />;
    }

    return (
      <SettingsEmptyPlaceholder>{t`Availability not available.`}</SettingsEmptyPlaceholder>
    );
  };

  return (
    <>
      <Section.Root>
        <Section.Header
          title={t`Who can install it`}
          description={t`Choose which clients see this app in their marketplace and can install it.`}
        />
        {renderAvailability()}
      </Section.Root>
      {!isOAuthOnly && (
        <SettingsAdminApplicationRegistrationGrants
          applicationRegistrationId={registration.id}
          availability={availability}
        />
      )}
    </>
  );
};
