import { TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER } from 'twenty-shared/application';

import { type FlatView } from 'src/engine/metadata-modules/flat-view/types/flat-view.type';

// Standard views, and the views the engine creates with an object (its index
// and its record page fields), which nobody made by hand.
export const isViewContractExempt = (
  view: Pick<FlatView, 'applicationUniversalIdentifier' | 'isSystemSideEffect'>,
): boolean =>
  view.isSystemSideEffect ||
  view.applicationUniversalIdentifier ===
    TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER;
