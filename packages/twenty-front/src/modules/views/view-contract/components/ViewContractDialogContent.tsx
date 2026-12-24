import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { currentWorkspaceMembersState } from '@/auth/states/currentWorkspaceMembersState';
import { useObjectMetadataItems } from '@/object-metadata/hooks/useObjectMetadataItems';
import { SettingsEmptyPlaceholder } from '@/settings/components/SettingsEmptyPlaceholder';
import { SettingsSectionSkeletonLoader } from '@/settings/components/SettingsSectionSkeletonLoader';
import { useAtomFamilySelectorValue } from '@/ui/utilities/state/jotai/hooks/useAtomFamilySelectorValue';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { viewFromViewIdFamilySelector } from '@/views/states/selectors/viewFromViewIdFamilySelector';
import { ViewContractForm } from '@/views/view-contract/components/ViewContractForm';
import { useSaveViewContract } from '@/views/view-contract/hooks/useSaveViewContract';
import { buildViewContractDraft } from '@/views/view-contract/utils/buildViewContractDraft';
import { useQuery } from '@apollo/client/react';
import { useLingui } from '@lingui/react/macro';
import { isDefined } from 'twenty-shared/utils';
import { Button } from 'twenty-ui/primitives/input';
import { ViewContractFormDocument } from '~/generated-metadata/graphql';

type ViewContractDialogContentProps = {
  viewId: string;
  shouldPublish: boolean;
  onClose: () => void;
};

export const ViewContractDialogContent = ({
  viewId,
  shouldPublish,
  onClose,
}: ViewContractDialogContentProps) => {
  const { t } = useLingui();
  const view = useAtomFamilySelectorValue(viewFromViewIdFamilySelector, {
    viewId,
  });
  const { objectMetadataItems } = useObjectMetadataItems();
  const currentWorkspaceMembers = useAtomStateValue(
    currentWorkspaceMembersState,
  );
  const currentWorkspaceMember = useAtomStateValue(currentWorkspaceMemberState);
  const { data, loading, refetch } = useQuery(ViewContractFormDocument, {
    variables: { viewId },
    fetchPolicy: 'network-only',
    notifyOnNetworkStatusChange: true,
  });
  const { saveViewContract, isSaving, saveErrorMessage } = useSaveViewContract({
    viewId,
    shouldPublish,
    onSaved: onClose,
  });

  const objectMetadataItem = objectMetadataItems.find(
    ({ id }) => id === view?.objectMetadataId,
  );

  if (loading) {
    return <SettingsSectionSkeletonLoader />;
  }

  if (!isDefined(data) || !isDefined(view) || !isDefined(objectMetadataItem)) {
    return (
      <div role="alert">
        <SettingsEmptyPlaceholder>
          {t`The contract could not be loaded`}
        </SettingsEmptyPlaceholder>
        <Button
          variant="outline"
          onClick={() => refetch()}
        >{t`Try again`}</Button>
      </div>
    );
  }

  const visibleFieldNames = view.viewFields
    .filter(({ isVisible }) => isVisible)
    .sort((viewFieldA, viewFieldB) => viewFieldA.position - viewFieldB.position)
    .flatMap(({ fieldMetadataId }) => {
      const field = objectMetadataItem.fields.find(
        ({ id }) => id === fieldMetadataId,
      );

      return isDefined(field) ? [field.name] : [];
    });

  return (
    <ViewContractForm
      objectNameSingular={objectMetadataItem.nameSingular}
      fields={objectMetadataItem.fields
        .filter(
          ({ name, isActive, isSystem }) =>
            (isActive && !isSystem) || visibleFieldNames.includes(name),
        )
        .map(({ name, label }) => ({ name, label }))}
      members={currentWorkspaceMembers.map(({ id, name, userEmail }) => ({
        id,
        name:
          `${name?.firstName ?? ''} ${name?.lastName ?? ''}`.trim() ||
          (userEmail ?? t`Unnamed member`),
      }))}
      responsibleOptions={data.viewContractResponsibleOptions}
      initialDraft={buildViewContractDraft({
        contract: data.viewContract,
        visibleFieldNames,
        objectFieldNames: objectMetadataItem.fields.map(({ name }) => name),
        responsibleOptions: data.viewContractResponsibleOptions,
        currentWorkspaceMemberId: currentWorkspaceMember?.id,
      })}
      shouldPublish={shouldPublish}
      isSaving={isSaving}
      saveErrorMessage={saveErrorMessage}
      onSave={saveViewContract}
      onCancel={onClose}
    />
  );
};
