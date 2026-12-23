import { TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER } from 'twenty-shared/application';
import { ViewVisibility } from 'twenty-shared/types';

import { findHandMadeTeamFlatViews } from 'src/database/commands/upgrade-version-command/2-51/utils/find-hand-made-team-flat-views.util';
import { type FlatPageLayoutWidgetMaps } from 'src/engine/metadata-modules/flat-page-layout-widget/types/flat-page-layout-widget-maps.type';
import { type FlatViewMaps } from 'src/engine/metadata-modules/flat-view/types/flat-view-maps.type';
import { getInitialObjectViewUniversalIdentifier } from 'src/engine/metadata-modules/view/utils/get-initial-object-view-universal-identifier.util';

const CUSTOM_APPLICATION_ID = 'custom-application-id';
const CUSTOM_APPLICATION_UNIVERSAL_IDENTIFIER =
  '5f0c2a52-5d0e-4c55-9d0a-0f6a6c1c7a01';
const OBJECT_UNIVERSAL_IDENTIFIER = '5f0c2a52-5d0e-4c55-9d0a-0f6a6c1c7a02';

const find = ({
  view = {},
  widgetConfigurations = [],
}: {
  view?: object;
  widgetConfigurations?: object[];
}) =>
  findHandMadeTeamFlatViews({
    flatViewMaps: {
      byUniversalIdentifier: {
        view: {
          id: 'view-id',
          visibility: ViewVisibility.WORKSPACE,
          applicationId: CUSTOM_APPLICATION_ID,
          universalIdentifier: 'view-universal-identifier',
          objectMetadataUniversalIdentifier: OBJECT_UNIVERSAL_IDENTIFIER,
          applicationUniversalIdentifier:
            CUSTOM_APPLICATION_UNIVERSAL_IDENTIFIER,
          isSystemSideEffect: false,
          isActive: true,
          deletedAt: null,
          overrides: null,
          ...view,
        },
      },
    } as unknown as FlatViewMaps,
    flatPageLayoutWidgetMaps: {
      byUniversalIdentifier: Object.fromEntries(
        widgetConfigurations.map((configuration, index) => [
          `widget-${index}`,
          { configuration },
        ]),
      ),
    } as unknown as FlatPageLayoutWidgetMaps,
    workspaceCustomApplicationId: CUSTOM_APPLICATION_ID,
  }).map(({ id }) => id);

describe('findHandMadeTeamFlatViews', () => {
  it('should keep a team view of the custom application that no widget uses', () => {
    expect(
      find({
        widgetConfigurations: [
          { configurationType: 'RECORD_TABLE', viewId: 'another-view-id' },
          { configurationType: 'RECORD_TABLE', viewId: null },
          { configurationType: 'IFRAME' },
        ],
      }),
    ).toEqual(['view-id']);
  });

  it.each([
    {
      title: 'an unlisted view',
      view: { visibility: ViewVisibility.UNLISTED },
    },
    {
      title: 'a standard view',
      view: {
        applicationUniversalIdentifier:
          TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER,
      },
    },
    {
      title: 'a view the engine creates with an object',
      view: { isSystemSideEffect: true },
    },
    {
      title: 'the initial view the server adds to an object',
      view: {
        universalIdentifier: getInitialObjectViewUniversalIdentifier({
          viewApplicationUniversalIdentifier:
            CUSTOM_APPLICATION_UNIVERSAL_IDENTIFIER,
          objectUniversalIdentifier: OBJECT_UNIVERSAL_IDENTIFIER,
        }),
      },
    },
    {
      title: 'a view of an installed app',
      view: { applicationId: 'installed-application-id' },
    },
  ])('should leave out $title', ({ view }) => {
    expect(find({ view })).toEqual([]);
  });

  it.each(['RECORD_TABLE', 'FIELDS', 'FIELD'])(
    'should leave out the view of a %s widget',
    (configurationType) => {
      expect(
        find({
          widgetConfigurations: [{ configurationType, viewId: 'view-id' }],
        }),
      ).toEqual([]);
    },
  );
});
