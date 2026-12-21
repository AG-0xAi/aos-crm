import { BETTY_TEMPLATES } from 'src/engine/api/mcp/constants/betty-template-catalog.constant';
import { getBettyTemplateState } from 'src/engine/api/mcp/utils/get-betty-template-state.util';
import { ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';

const WORKSPACE_ID = 'workspace-a';
const REGISTRATION = {
  id: 'registration-id',
  sourceType: ApplicationRegistrationSourceType.TARBALL,
  isListed: true,
};

const stateFor = (
  application: { version?: string | null } | null,
  availability = ApplicationRegistrationAvailability.ALL,
) =>
  getBettyTemplateState({
    template: BETTY_TEMPLATES[0],
    workspaceId: WORKSPACE_ID,
    applicationRegistrationLookupService: {
      findOneByUniversalIdentifierGlobal: jest
        .fn()
        .mockResolvedValue(REGISTRATION),
      findGrantedRegistrationIds: jest.fn().mockResolvedValue(new Set()),
      findAvailabilityByRegistrationIds: jest
        .fn()
        .mockResolvedValue(new Map([[REGISTRATION.id, availability]])),
    } as never,
    applicationLookupService: {
      findByUniversalIdentifier: jest.fn().mockResolvedValue(application),
    } as never,
  });

describe('getBettyTemplateState', () => {
  it('does not count an application row without a version as installed', async () => {
    await expect(stateFor({ version: null })).resolves.toMatchObject({
      isRegistered: true,
      isInstalled: false,
    });
  });

  it('counts a row with a version as installed', async () => {
    await expect(stateFor({ version: '1.0.0' })).resolves.toMatchObject({
      isInstalled: true,
    });
  });

  it('reports not installed when there is no row', async () => {
    await expect(stateFor(null)).resolves.toMatchObject({
      isInstalled: false,
    });
  });

  it('does not let a row without a version open a NONE registration', async () => {
    await expect(
      stateFor({ version: null }, ApplicationRegistrationAvailability.NONE),
    ).resolves.toMatchObject({ isRegistered: false, isInstalled: false });
  });

  it('keeps a NONE registration reachable when it is installed', async () => {
    await expect(
      stateFor({ version: '1.0.0' }, ApplicationRegistrationAvailability.NONE),
    ).resolves.toMatchObject({ isRegistered: true, isInstalled: true });
  });
});
