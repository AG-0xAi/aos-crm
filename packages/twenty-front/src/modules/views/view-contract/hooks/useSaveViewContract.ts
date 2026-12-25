import { useUpdateMetadataStoreDraft } from '@/metadata-store/hooks/useUpdateMetadataStoreDraft';
import { type FlatView } from '@/metadata-store/types/FlatView';
import { useMutation } from '@apollo/client/react';
import { t } from '@lingui/core/macro';
import { isErrorLike } from '@apollo/client/errors';
import { useState } from 'react';
import { useToast } from 'twenty-ui/components/feedback';
import {
  SetViewContractDocument,
  ViewContractBannerDocument,
  type ViewContractInput,
  ViewContractsDocument,
  ViewContractStatus,
  ViewVisibility,
} from '~/generated-metadata/graphql';
import { getErrorMessageFromApolloError } from '~/utils/get-error-message-from-apollo-error.util';

export const useSaveViewContract = ({
  viewId,
  shouldPublish,
  onSaved,
}: {
  viewId: string;
  shouldPublish: boolean;
  onSaved: () => void;
}) => {
  const { enqueueToast } = useToast();
  const { updateInDraft, applyChanges } = useUpdateMetadataStoreDraft();
  const [saveErrorMessage, setSaveErrorMessage] = useState<string>();
  const [setViewContract, { loading: isSaving }] = useMutation(
    SetViewContractDocument,
    { refetchQueries: [ViewContractsDocument, ViewContractBannerDocument] },
  );

  const saveViewContract = async (contract: ViewContractInput) => {
    setSaveErrorMessage(undefined);

    try {
      const { data } = await setViewContract({
        variables: { viewId, contract, shouldPublish },
      });

      if (shouldPublish) {
        updateInDraft('views', [
          { id: viewId, visibility: ViewVisibility.WORKSPACE } as FlatView,
        ]);
        applyChanges();
      }

      enqueueToast(
        data?.setViewContract.contract.status === ViewContractStatus.INCOMPLETE
          ? {
              status: 'warning',
              children: t`Contract saved as Incomplete. Its owner has a task to complete it.`,
            }
          : { status: 'success', children: t`Contract saved` },
      );
      onSaved();
    } catch (error) {
      // fetch rejects with a TypeError when the request never got an answer
      if (error instanceof TypeError) {
        setSaveErrorMessage(
          t`Could not reach the server. Check your connection and try again.`,
        );

        return;
      }

      setSaveErrorMessage(
        isErrorLike(error)
          ? getErrorMessageFromApolloError(error)
          : t`An error occurred.`,
      );
    }
  };

  return { saveViewContract, isSaving, saveErrorMessage };
};
