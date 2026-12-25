import { useHasPermissionFlag } from '@/settings/roles/hooks/useHasPermissionFlag';
import { useGetCurrentViewOnly } from '@/views/hooks/useGetCurrentViewOnly';
import { ViewContractBannerContent } from '@/views/view-contract/components/ViewContractBannerContent';
import {
  PermissionFlagType,
  ViewVisibility,
} from '~/generated-metadata/graphql';

export const ViewContractBanner = () => {
  const { currentView } = useGetCurrentViewOnly();
  const hasViewsPermission = useHasPermissionFlag(PermissionFlagType.VIEWS);

  if (
    !hasViewsPermission ||
    currentView?.visibility !== ViewVisibility.WORKSPACE
  ) {
    return null;
  }

  return (
    <ViewContractBannerContent key={currentView.id} viewId={currentView.id} />
  );
};
