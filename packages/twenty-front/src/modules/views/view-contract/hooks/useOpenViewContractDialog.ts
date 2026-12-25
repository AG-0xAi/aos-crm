import { useDialog } from '@/ui/layout/dialog/hooks/useDialog';
import { useSetAtomState } from '@/ui/utilities/state/jotai/hooks/useSetAtomState';
import { VIEW_CONTRACT_DIALOG_ID } from '@/views/view-contract/constants/ViewContractDialogId';
import { viewContractDialogState } from '@/views/view-contract/states/viewContractDialogState';
import { useCallback } from 'react';

export const useOpenViewContractDialog = () => {
  const setViewContractDialog = useSetAtomState(viewContractDialogState);
  const { openDialog } = useDialog();

  const openViewContractDialog = useCallback(
    ({
      viewId,
      shouldPublish = false,
    }: {
      viewId: string;
      shouldPublish?: boolean;
    }) => {
      setViewContractDialog({ viewId, shouldPublish });
      openDialog(VIEW_CONTRACT_DIALOG_ID);
    },
    [openDialog, setViewContractDialog],
  );

  return { openViewContractDialog };
};
