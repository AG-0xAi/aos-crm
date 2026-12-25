import { currentWorkspaceMembersState } from '@/auth/states/currentWorkspaceMembersState';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { useLingui } from '@lingui/react/macro';
import { isNonEmptyString } from '@sniptt/guards';

export const useGetViewContractOwnerName = () => {
  const { t } = useLingui();
  const currentWorkspaceMembers = useAtomStateValue(
    currentWorkspaceMembersState,
  );

  const getViewContractOwnerName = (ownerWorkspaceMemberId: string) => {
    const owner = currentWorkspaceMembers.find(
      ({ id }) => id === ownerWorkspaceMemberId,
    );
    const name =
      `${owner?.name?.firstName ?? ''} ${owner?.name?.lastName ?? ''}`.trim();

    return isNonEmptyString(name)
      ? name
      : (owner?.userEmail ?? t`Unknown member`);
  };

  return { getViewContractOwnerName };
};
