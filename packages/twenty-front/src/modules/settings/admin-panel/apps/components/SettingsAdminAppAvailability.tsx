import { useApolloAdminClient } from '@/settings/admin-panel/apollo/hooks/useApolloAdminClient';
import { getApplicationRegistrationAvailabilityLabel } from '@/settings/admin-panel/apps/utils/getApplicationRegistrationAvailabilityLabel';
import { useQuery } from '@apollo/client/react';
import { isDefined } from 'twenty-shared/utils';
import { OverflowingTextWithTooltip } from 'twenty-ui/primitives/typography';
import {
  ApplicationRegistrationSourceType,
  FindApplicationRegistrationAvailabilityDocument,
} from '~/generated-admin/graphql';

type SettingsAdminAppAvailabilityProps = {
  applicationRegistrationId: string;
  sourceType: string;
};

// LEAN-DEBT: one query per listed app (25 per page); move availability into
// findAllApplicationRegistrations when the server list exposes it
export const SettingsAdminAppAvailability = ({
  applicationRegistrationId,
  sourceType,
}: SettingsAdminAppAvailabilityProps) => {
  const apolloAdminClient = useApolloAdminClient();
  const isOAuthOnly =
    sourceType === ApplicationRegistrationSourceType.OAUTH_ONLY;

  const { data, loading } = useQuery(
    FindApplicationRegistrationAvailabilityDocument,
    {
      client: apolloAdminClient,
      variables: { applicationRegistrationId },
      skip: isOAuthOnly,
    },
  );

  const availability =
    data?.findApplicationRegistrationAvailability.availability;

  if (isDefined(availability)) {
    return (
      <OverflowingTextWithTooltip
        text={getApplicationRegistrationAvailabilityLabel(availability)}
      />
    );
  }

  return loading ? '…' : '—';
};
