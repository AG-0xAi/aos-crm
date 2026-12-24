import { ViewContractStatus } from 'src/engine/metadata-modules/view/enums/view-contract-status.enum';
import { buildViewContractTaskContent } from 'src/engine/metadata-modules/view/utils/build-view-contract-task-content.util';

const WARNING = 'Han cambiado las opciones del campo stage.';

const build = (
  overrides: Partial<Parameters<typeof buildViewContractTaskContent>[0]>,
  status = ViewContractStatus.INCOMPLETE,
) =>
  buildViewContractTaskContent({
    view: { id: 'view-id', name: 'Pipeline' },
    contract: {
      status,
      statusChangedAt: null,
      lastDataChangeAt: null,
      expectedFreshnessDays: 7,
      expiresOn: '2027-06-30',
    },
    missingItems: [],
    missingTriggers: [],
    selectWarnings: [],
    archiveWarningDate: null,
    isExpired: false,
    ...overrides,
  });

describe('buildViewContractTaskContent', () => {
  it('should only give the select warning when an INCOMPLETE contract no longer misses anything', () => {
    const { title, body } = build({
      selectWarnings: [WARNING],
      archiveWarningDate: '2027-01-01',
    });

    expect(title).toBe(
      'Revisa la vista «Pipeline»: han cambiado las opciones de un campo que usa',
    );
    expect(body).toBe(`Vista «Pipeline» (view-id).\n\n${WARNING}`);
  });

  it('should name the missing triggers before the select warning', () => {
    expect(
      build({ missingTriggers: ['proposal sent'], selectWarnings: [WARNING] })
        .body,
    ).toBe(
      `Vista «Pipeline» (view-id).\n\nSin disparador activo para «proposal sent».\n\n${WARNING}`,
    );
  });

  it.each([true, false])(
    'should ask to move or remove expiresOn when archived for being expired: %s',
    (isExpired) => {
      expect(
        build({ isExpired }, ViewContractStatus.ARCHIVED).body.includes(
          'expiresOn',
        ),
      ).toBe(isExpired);
    },
  );
});
