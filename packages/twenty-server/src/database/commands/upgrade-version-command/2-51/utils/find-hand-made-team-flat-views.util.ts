import { isDefined } from 'twenty-shared/utils';

import { type FlatPageLayoutWidgetMaps } from 'src/engine/metadata-modules/flat-page-layout-widget/types/flat-page-layout-widget-maps.type';
import { type FlatViewMaps } from 'src/engine/metadata-modules/flat-view/types/flat-view-maps.type';
import { type FlatView } from 'src/engine/metadata-modules/flat-view/types/flat-view.type';
import { findTeamFlatViews } from 'src/engine/metadata-modules/view/utils/find-team-flat-views.util';
import { isViewContractExempt } from 'src/engine/metadata-modules/view/utils/is-view-contract-exempt.util';

// Views of installed apps and views shown by a widget are team views too, but
// nobody in the workspace made them by hand.
export const findHandMadeTeamFlatViews = ({
  flatViewMaps,
  flatPageLayoutWidgetMaps,
  workspaceCustomApplicationId,
}: {
  flatViewMaps: FlatViewMaps;
  flatPageLayoutWidgetMaps: FlatPageLayoutWidgetMaps;
  workspaceCustomApplicationId: string;
}): FlatView[] => {
  const widgetViewIds = new Set(
    Object.values(flatPageLayoutWidgetMaps.byUniversalIdentifier)
      .filter(isDefined)
      .map(({ configuration }) =>
        'viewId' in configuration ? configuration.viewId : undefined,
      )
      .filter(isDefined),
  );

  return findTeamFlatViews(flatViewMaps).filter(
    (view) =>
      !isViewContractExempt(view) &&
      view.applicationId === workspaceCustomApplicationId &&
      !widgetViewIds.has(view.id),
  );
};
