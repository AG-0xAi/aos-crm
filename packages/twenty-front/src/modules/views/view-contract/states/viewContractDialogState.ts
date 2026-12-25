import { createAtomState } from '@/ui/utilities/state/jotai/utils/createAtomState';

type ViewContractDialogState = {
  viewId: string;
  shouldPublish: boolean;
  openerDropdownId?: string;
};

export const viewContractDialogState =
  createAtomState<ViewContractDialogState | null>({
    key: 'viewContractDialogState',
    defaultValue: null,
  });
