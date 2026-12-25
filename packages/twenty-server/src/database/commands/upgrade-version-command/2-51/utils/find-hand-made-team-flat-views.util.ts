import { isDefined, isWidgetViewType } from 'twenty-shared/utils';

import { type FlatObjectMetadataMaps } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata-maps.type';
import { type FlatPageLayoutWidgetMaps } from 'src/engine/metadata-modules/flat-page-layout-widget/types/flat-page-layout-widget-maps.type';
import { type FlatViewMaps } from 'src/engine/metadata-modules/flat-view/types/flat-view-maps.type';
import { type FlatView } from 'src/engine/metadata-modules/flat-view/types/flat-view.type';
import { resolveEffectiveFlatEntity } from 'src/engine/metadata-modules/overrides/utils/resolve-effective-flat-entity.util';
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
  flatObjectMetadataMaps,
  workspaceCustomApplicationId,
}: {
  flatViewMaps: FlatViewMaps;
  flatPageLayoutWidgetMaps: FlatPageLayoutWidgetMaps;
  flatObjectMetadataMaps: FlatObjectMetadataMaps;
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

  const isOnActiveObject = (view: FlatView): boolean => {
    const flatObjectMetadata =
      flatObjectMetadataMaps.byUniversalIdentifier[
        view.objectMetadataUniversalIdentifier
      ];

    return (
      isDefined(flatObjectMetadata) &&
      resolveEffectiveFlatEntity({
        metadataName: 'objectMetadata',
        flatEntity: flatObjectMetadata,
      }).isActive
    );
  };

  return findTeamFlatViews(flatViewMaps).filter(
    (view) =>
      !isViewContractExempt(view) &&
      view.applicationId === workspaceCustomApplicationId &&
      !isWidgetViewType(view.type) &&
      !widgetViewIds.has(view.id) &&
      isOnActiveObject(view) &&
      !isInitialObjectView(view),
  );
};
