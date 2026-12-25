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
    isArchivingEnabled: true,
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

  it('should name the responsible that no longer exists before the missing triggers', () => {
    expect(
      build({
        missingResponsible: 'el responsable «Nightly sync»',
        missingTriggers: ['sent'],
      }),
    ).toEqual({
      title:
        'Completa el contrato de la vista «Pipeline»: el responsable «Nightly sync» ya no existe',
      body: 'Vista «Pipeline» (view-id).\n\nEl responsable «Nightly sync» ya no existe.\n\nSin disparador activo para «sent».',
    });
  });

  it('should mention archiving in the title and the body when it is on', () => {
    expect(
      build({ missingItems: ['purpose'], archiveWarningDate: '2027-01-01' }),
    ).toEqual({
      title:
        'Esta vista no tiene contrato: decláralo o se archivará («Pipeline»)',
      body: 'Vista «Pipeline» (view-id).\n\nFalta por declarar: para qué sirve.\n\nSi sigue así, la vista se archivará el 2027-01-01.',
    });
  });

  it.each([{ missingItems: ['purpose'] }, { missingTriggers: ['sent'] }])(
    'should not mention archiving when it is off: %j',
    (missing) => {
      const { title, body } = build({
        ...missing,
        isArchivingEnabled: false,
        archiveWarningDate: '2027-01-01',
      });

      expect(`${title}\n${body}`).not.toMatch(/archiv/i);
    },
  );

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
