import { useGetCurrentViewOnly } from '@/views/hooks/useGetCurrentViewOnly';
import { ViewContractBannerContent } from '@/views/view-contract/components/ViewContractBannerContent';
import { ViewVisibility } from '~/generated-metadata/graphql';

export const ViewContractBanner = () => {
  const { currentView } = useGetCurrentViewOnly();

  if (currentView?.visibility !== ViewVisibility.WORKSPACE) {
    return null;
  }

  return (
    <ViewContractBannerContent key={currentView.id} viewId={currentView.id} />
  );
};
