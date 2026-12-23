import { ViewVisibility } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

import { type FlatViewMaps } from 'src/engine/metadata-modules/flat-view/types/flat-view-maps.type';
import { type FlatView } from 'src/engine/metadata-modules/flat-view/types/flat-view.type';
import { resolveEffectiveFlatEntity } from 'src/engine/metadata-modules/overrides/utils/resolve-effective-flat-entity.util';

export const findTeamFlatViews = (flatViewMaps: FlatViewMaps): FlatView[] =>
  Object.values(flatViewMaps.byUniversalIdentifier)
    .filter(isDefined)
    .map((flatEntity) =>
      resolveEffectiveFlatEntity({ metadataName: 'view', flatEntity }),
    )
    .filter(
      (view) =>
        view.visibility === ViewVisibility.WORKSPACE &&
        view.isActive &&
        !isDefined(view.deletedAt),
    );
