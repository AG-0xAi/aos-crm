import { MarketplaceQueryService } from 'src/engine/core-modules/application/application-marketplace/marketplace-query.service';
import { ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';

const GRANTED_UNIVERSAL_IDENTIFIER = 'e591c455-b58d-471b-9b56-99d444b33c0c';
const NPM_UNIVERSAL_IDENTIFIER = '66a504cc-0a75-410e-a43f-cdeae1db1522';
const WORKSPACE_A = 'workspace-a';
const WORKSPACE_B = 'workspace-b';

type World = {
  registrations: Record<string, unknown>[];
  grants: { registrationId: string; workspaceId: string }[];
  installed: {
    workspaceId: string;
    universalIdentifier: string;
    version?: string | null;
  }[];
};

const registration = (overrides: Record<string, unknown>) => ({
  id: `id-${overrides.universalIdentifier}`,
  name: 'App',
  manifest: null,
  sourceType: ApplicationRegistrationSourceType.TARBALL,
  isListed: false,
  availability: ApplicationRegistrationAvailability.NONE,
  ...overrides,
});

const buildService = (world: World) => {
  const lookup = {
    findOneByUniversalIdentifierGlobal: jest.fn(
      async (universalIdentifier: string) =>
        world.registrations.find(
          (candidate) => candidate.universalIdentifier === universalIdentifier,
        ) ?? null,
    ),
    findManyAccessInfoByUniversalIdentifiers: jest.fn(
      async (universalIdentifiers: string[]) =>
        world.registrations.filter((candidate) =>
          universalIdentifiers.includes(
            candidate.universalIdentifier as string,
          ),
        ),
    ),
    findAvailabilityByRegistrationIds: jest.fn(
      async (ids: string[]) =>
        new Map(
          world.registrations
            .filter(
              (candidate) =>
                ids.includes(candidate.id as string) &&
                candidate.availability !== undefined,
            )
            .map((candidate) => [
              candidate.id as string,
              candidate.availability,
            ]),
        ),
    ),
    findGrantedRegistrationIds: jest.fn(
      async ({ workspaceId }: { workspaceId: string }) =>
        new Set(
          world.grants
            .filter((grant) => grant.workspaceId === workspaceId)
            .map((grant) => grant.registrationId),
        ),
    ),
  };
  const cache = {
    get: jest.fn(async () =>
      Object.fromEntries(
        world.registrations.map((candidate) => [
          candidate.universalIdentifier,
          {
            id: candidate.universalIdentifier,
            name: 'App',
            isVetted: false,
          },
        ]),
      ),
    ),
  };

  return new MarketplaceQueryService(
    lookup as never,
    {
      buildGalleryImageUrls: jest.fn().mockReturnValue([]),
      buildLogoUrl: jest.fn().mockReturnValue(null),
    } as never,
    cache as never,
    {
      countInstalledWorkspacesForApplication: jest.fn().mockResolvedValue(0),
      findManyInstalledFlatApplications: jest.fn(async (workspaceId: string) =>
        world.installed
          .filter((app) => app.workspaceId === workspaceId)
          .map((app) => ({ version: '1.0.0', ...app })),
      ),
    } as never,
  );
};

const grantedApp = registration({
  universalIdentifier: GRANTED_UNIVERSAL_IDENTIFIER,
  availability: ApplicationRegistrationAvailability.GRANTED,
});

const worldWithGrantFor = (workspaceId: string): World => ({
  registrations: [grantedApp],
  grants: [{ registrationId: grantedApp.id, workspaceId }],
  installed: [],
});

describe('MarketplaceQueryService', () => {
  describe('catalog', () => {
    it('lists a GRANTED app only to the workspace holding the grant', async () => {
      const service = buildService(worldWithGrantFor(WORKSPACE_A));

      await expect(
        service.findManyMarketplaceApps({ workspaceId: WORKSPACE_A }),
      ).resolves.toHaveLength(1);
      await expect(
        service.findManyMarketplaceApps({ workspaceId: WORKSPACE_B }),
      ).resolves.toEqual([]);
    });

    it('shows the public caller only ALL apps', async () => {
      const service = buildService({
        registrations: [
          grantedApp,
          registration({
            universalIdentifier: NPM_UNIVERSAL_IDENTIFIER,
            sourceType: ApplicationRegistrationSourceType.NPM,
            isListed: true,
            availability: ApplicationRegistrationAvailability.ALL,
          }),
        ],
        grants: [{ registrationId: grantedApp.id, workspaceId: WORKSPACE_A }],
        installed: [],
      });

      await expect(service.findManyMarketplaceApps()).resolves.toEqual([
        expect.objectContaining({ id: NPM_UNIVERSAL_IDENTIFIER }),
      ]);
    });

    it('keeps an app installed in the workspace even when it is NONE', async () => {
      const service = buildService({
        registrations: [
          registration({ universalIdentifier: GRANTED_UNIVERSAL_IDENTIFIER }),
        ],
        grants: [],
        installed: [
          {
            workspaceId: WORKSPACE_A,
            universalIdentifier: GRANTED_UNIVERSAL_IDENTIFIER,
          },
        ],
      });

      await expect(
        service.findManyMarketplaceApps({ workspaceId: WORKSPACE_A }),
      ).resolves.toHaveLength(1);
      await expect(
        service.findManyMarketplaceApps({ workspaceId: WORKSPACE_B }),
      ).resolves.toEqual([]);
    });
  });

  it('does not treat an application row without a version as installed', async () => {
    const service = buildService({
      registrations: [
        registration({ universalIdentifier: GRANTED_UNIVERSAL_IDENTIFIER }),
      ],
      grants: [],
      installed: [
        {
          workspaceId: WORKSPACE_A,
          universalIdentifier: GRANTED_UNIVERSAL_IDENTIFIER,
          version: null,
        },
      ],
    });

    await expect(
      service.findManyMarketplaceApps({ workspaceId: WORKSPACE_A }),
    ).resolves.toEqual([]);
  });

  describe('registration without an access row', () => {
    const noRowApp = registration({
      universalIdentifier: GRANTED_UNIVERSAL_IDENTIFIER,
      availability: undefined,
    });
    const world: World = {
      registrations: [noRowApp],
      grants: [{ registrationId: noRowApp.id, workspaceId: WORKSPACE_A }],
      installed: [],
    };

    it('is NONE: absent from the catalog and refused by id, grant or not', async () => {
      const service = buildService(world);

      await expect(service.findManyMarketplaceApps()).resolves.toEqual([]);
      await expect(
        service.findManyMarketplaceApps({ workspaceId: WORKSPACE_A }),
      ).resolves.toEqual([]);
      await expect(
        service.findInstallableRegistrationByUniversalIdentifier({
          universalIdentifier: GRANTED_UNIVERSAL_IDENTIFIER,
          workspaceId: WORKSPACE_A,
        }),
      ).rejects.toThrow('No application registration found');
    });
  });

  describe('detail', () => {
    it('answers not found to a workspace without the grant', async () => {
      const service = buildService(worldWithGrantFor(WORKSPACE_A));

      await expect(
        service.findMarketplaceAppDetail(
          GRANTED_UNIVERSAL_IDENTIFIER,
          WORKSPACE_B,
        ),
      ).rejects.toThrow('No application registration found');
      await expect(
        service.findMarketplaceAppDetail(GRANTED_UNIVERSAL_IDENTIFIER),
      ).rejects.toThrow('No application registration found');
    });

    it('serves the detail to the workspace holding the grant', async () => {
      const service = buildService(worldWithGrantFor(WORKSPACE_A));

      await expect(
        service.findMarketplaceAppDetail(
          GRANTED_UNIVERSAL_IDENTIFIER,
          WORKSPACE_A,
        ),
      ).resolves.toMatchObject({
        universalIdentifier: GRANTED_UNIVERSAL_IDENTIFIER,
      });
    });

    it('still serves an unlisted NPM registration installed in the caller workspace', async () => {
      const service = buildService({
        registrations: [
          registration({
            universalIdentifier: NPM_UNIVERSAL_IDENTIFIER,
            sourceType: ApplicationRegistrationSourceType.NPM,
          }),
        ],
        grants: [],
        installed: [
          {
            workspaceId: WORKSPACE_A,
            universalIdentifier: NPM_UNIVERSAL_IDENTIFIER,
          },
        ],
      });

      await expect(
        service.findMarketplaceAppDetail(NPM_UNIVERSAL_IDENTIFIER, WORKSPACE_A),
      ).resolves.toMatchObject({
        universalIdentifier: NPM_UNIVERSAL_IDENTIFIER,
      });
      await expect(
        service.findMarketplaceAppDetail(NPM_UNIVERSAL_IDENTIFIER, WORKSPACE_B),
      ).rejects.toThrow('No application registration found');
    });
  });

  describe('install lookup', () => {
    it('keeps the plain lookup independent from access', async () => {
      const service = buildService(worldWithGrantFor(WORKSPACE_A));

      await expect(
        service.findRegistrationByUniversalIdentifier(
          GRANTED_UNIVERSAL_IDENTIFIER,
        ),
      ).resolves.toMatchObject({
        universalIdentifier: GRANTED_UNIVERSAL_IDENTIFIER,
      });
    });

    it('refuses the install lookup to a workspace without the grant', async () => {
      const service = buildService(worldWithGrantFor(WORKSPACE_A));

      await expect(
        service.findInstallableRegistrationByUniversalIdentifier({
          universalIdentifier: GRANTED_UNIVERSAL_IDENTIFIER,
          workspaceId: WORKSPACE_B,
        }),
      ).rejects.toThrow('No application registration found');
    });

    it('allows the install lookup to the workspace holding the grant', async () => {
      const service = buildService(worldWithGrantFor(WORKSPACE_A));

      await expect(
        service.findInstallableRegistrationByUniversalIdentifier({
          universalIdentifier: GRANTED_UNIVERSAL_IDENTIFIER,
          workspaceId: WORKSPACE_A,
        }),
      ).resolves.toMatchObject({
        universalIdentifier: GRANTED_UNIVERSAL_IDENTIFIER,
      });
    });

    it('refuses a NONE app to everyone who has not installed it', async () => {
      const service = buildService({
        registrations: [
          registration({ universalIdentifier: GRANTED_UNIVERSAL_IDENTIFIER }),
        ],
        grants: [],
        installed: [],
      });

      await expect(
        service.findInstallableRegistrationByUniversalIdentifier({
          universalIdentifier: GRANTED_UNIVERSAL_IDENTIFIER,
          workspaceId: WORKSPACE_A,
        }),
      ).rejects.toThrow('No application registration found');
    });
  });
});
