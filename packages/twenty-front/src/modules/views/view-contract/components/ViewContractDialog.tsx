import { DialogInstance } from '@/ui/layout/dialog/components/DialogInstance';
import { useDialog } from '@/ui/layout/dialog/hooks/useDialog';
import { useAtomState } from '@/ui/utilities/state/jotai/hooks/useAtomState';
import { ViewContractDialogContent } from '@/views/view-contract/components/ViewContractDialogContent';
import { VIEW_CONTRACT_DIALOG_ID } from '@/views/view-contract/constants/ViewContractDialogId';
import { viewContractDialogState } from '@/views/view-contract/states/viewContractDialogState';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { isDefined } from 'twenty-shared/utils';
import { IconButton } from 'twenty-ui/components/input';
import { IconX } from 'twenty-ui/icon';
import { Dialog } from 'twenty-ui/primitives/surfaces';
import { themeCssVariables } from 'twenty-ui/theme';

const StyledHeader = styled.div`
  position: relative;
`;

const StyledCloseButton = styled.div`
  position: absolute;
  right: ${themeCssVariables.spacing[3]};
  top: ${themeCssVariables.spacing[3]};
`;

export const ViewContractDialog = () => {
  const { t } = useLingui();
  const [viewContractDialog, setViewContractDialog] = useAtomState(
    viewContractDialogState,
  );
  const { closeDialog } = useDialog();

  if (!isDefined(viewContractDialog)) {
    return null;
  }

  const { viewId, shouldPublish } = viewContractDialog;

  const handleClose = () => {
    closeDialog(VIEW_CONTRACT_DIALOG_ID);
    setViewContractDialog(null);
  };

  return (
    <DialogInstance
      dialogId={VIEW_CONTRACT_DIALOG_ID}
      onClose={handleClose}
      renderInDocumentBody
    >
      {({ onKeyDown }) => (
        <Dialog.Popup onKeyDown={onKeyDown} size="lg">
          <Dialog.Header render={<StyledHeader />}>
            <Dialog.Title>
              {shouldPublish
                ? t`Share the view with your team`
                : t`View contract`}
            </Dialog.Title>
            <Dialog.Description>
              {t`A team view says what it is for, where its data comes from and who keeps it up to date.`}
            </Dialog.Description>
            <StyledCloseButton>
              <Dialog.Close
                render={
                  <IconButton aria-label={t`Close`} variant="ghost">
                    <IconX />
                  </IconButton>
                }
              />
            </StyledCloseButton>
          </Dialog.Header>
          <Dialog.Body>
            <ViewContractDialogContent
              key={viewId}
              viewId={viewId}
              shouldPublish={shouldPublish}
              onClose={handleClose}
            />
          </Dialog.Body>
        </Dialog.Popup>
      )}
    </DialogInstance>
  );
};
