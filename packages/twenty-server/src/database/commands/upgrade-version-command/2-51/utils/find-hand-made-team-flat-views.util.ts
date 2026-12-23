import { isDefined } from 'twenty-shared/utils';

import { type FlatPageLayoutWidgetMaps } from 'src/engine/metadata-modules/flat-page-layout-widget/types/flat-page-layout-widget-maps.type';
import { type FlatViewMaps } from 'src/engine/metadata-modules/flat-view/types/flat-view-maps.type';
import { type FlatView } from 'src/engine/metadata-modules/flat-view/types/flat-view.type';
import { findTeamFlatViews } from 'src/engine/metadata-modules/view/utils/find-team-flat-views.util';
import { getInitialObjectViewUniversalIdentifier } from 'src/engine/metadata-modules/view/utils/get-initial-object-view-universal-identifier.util';
import { isViewContractExempt } from 'src/engine/metadata-modules/view/utils/is-view-contract-exempt.util';

// The initial "All ..." view the server adds to each object belongs to the
// custom application and is not flagged as a system side effect, so only its
// deterministic identifier tells it apart from a view made by hand.
const isInitialObjectView = (view: FlatView): boolean =>
  view.universalIdentifier ===
  getInitialObjectViewUniversalIdentifier({
    viewApplicationUniversalIdentifier: view.applicationUniversalIdentifier,
    objectUniversalIdentifier: view.objectMetadataUniversalIdentifier,
  });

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
      !widgetViewIds.has(view.id) &&
      !isInitialObjectView(view),
  );
};
