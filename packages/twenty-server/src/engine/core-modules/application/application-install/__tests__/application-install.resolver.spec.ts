import { ApplicationInstallResolver } from 'src/engine/core-modules/application/application-install/application-install.resolver';
import { MarketplaceQueryService } from 'src/engine/core-modules/application/application-marketplace/marketplace-query.service';
import { ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';

const NPM_UNIVERSAL_IDENTIFIER = '66a504cc-0a75-410e-a43f-cdeae1db1522';
const FINANZAS_UNIVERSAL_IDENTIFIER = 'e591c455-b58d-471b-9b56-99d444b33c0c';
const CUSTOM_UNIVERSAL_IDENTIFIER = '0c3d6a4e-5f7b-4a59-9d2e-1b8f6a7c4e10';
const WORKSPACE = { id: 'workspace-id' } as never;
const OTHER_WORKSPACE = { id: 'other-workspace-id' } as never;

const registrations: Record<string, Record<string, unknown>> = {
  [NPM_UNIVERSAL_IDENTIFIER]: {
    id: 'npm-registration-id',
    universalIdentifier: NPM_UNIVERSAL_IDENTIFIER,
    sourceType: ApplicationRegistrationSourceType.NPM,
    isListed: false,
    availability: ApplicationRegistrationAvailability.ALL,
  },
  [FINANZAS_UNIVERSAL_IDENTIFIER]: {
    id: 'finanzas-registration-id',
    universalIdentifier: FINANZAS_UNIVERSAL_IDENTIFIER,
    sourceType: ApplicationRegistrationSourceType.TARBALL,
    isListed: false,
    availability: ApplicationRegistrationAvailability.ALL,
  },
  [CUSTOM_UNIVERSAL_IDENTIFIER]: {
    id: 'custom-registration-id',
    universalIdentifier: CUSTOM_UNIVERSAL_IDENTIFIER,
    sourceType: ApplicationRegistrationSourceType.TARBALL,
    isListed: false,
    availability: ApplicationRegistrationAvailability.GRANTED,
  },
};

const setup = () => {
  const grants = new Set(['custom-registration-id:workspace-id']);
  const install = jest.fn().mockResolvedValue(undefined);
  const marketplaceQueryService = new MarketplaceQueryService(
    {
      findOneByUniversalIdentifierGlobal: jest.fn(
        async (universalIdentifier: string) =>
          registrations[universalIdentifier] ?? null,
      ),
      findAvailabilityByRegistrationIds: jest.fn(
        async (ids: string[]) =>
          new Map(
            Object.values(registrations)
              .filter((registration) => ids.includes(registration.id as string))
              .map((registration) => [
                registration.id as string,
                registration.availability,
              ]),
          ),
      ),
      findGrantedRegistrationIds: jest.fn(
        async ({
          workspaceId,
          applicationRegistrationIds,
        }: {
          workspaceId: string;
          applicationRegistrationIds: string[];
        }) =>
          new Set(
            applicationRegistrationIds.filter((id) =>
              grants.has(`${id}:${workspaceId}`),
            ),
          ),
      ),
    } as never,
    {} as never,
    {} as never,
    {
      findManyInstalledFlatApplications: jest.fn().mockResolvedValue([]),
    } as never,
  );
  const resolver = new ApplicationInstallResolver(
    { findOneApplicationOrThrow: jest.fn().mockResolvedValue({}) } as never,
    { installApplication: install } as never,
    marketplaceQueryService,
    {} as never,
    {} as never,
  );

  return { resolver, install };
};

describe('ApplicationInstallResolver install paths', () => {
  it('refuses to install a hidden NPM app by id with installApplication', async () => {
    const { resolver, install } = setup();

    await expect(
      resolver.installApplication(
        NPM_UNIVERSAL_IDENTIFIER,
        undefined,
        WORKSPACE,
      ),
    ).rejects.toThrow('No application registration found');
    expect(install).not.toHaveBeenCalled();
  });

  it('refuses to install a hidden NPM app by id with installMarketplaceApp', async () => {
    const { resolver, install } = setup();

    await expect(
      resolver.installMarketplaceApp(
        NPM_UNIVERSAL_IDENTIFIER,
        undefined,
        WORKSPACE,
      ),
    ).rejects.toThrow('No application registration found');
    expect(install).not.toHaveBeenCalled();
  });

  it('installs the TARBALL registration (Finanzas)', async () => {
    const { resolver, install } = setup();

    await resolver.installApplication(
      FINANZAS_UNIVERSAL_IDENTIFIER,
      undefined,
      WORKSPACE,
    );

    expect(install).toHaveBeenCalledWith(
      expect.objectContaining({
        appRegistrationId: 'finanzas-registration-id',
        workspaceId: 'workspace-id',
      }),
    );
  });

  it.each(['installApplication', 'installMarketplaceApp'] as const)(
    'installs a GRANTED app with %s only for the workspace holding the grant',
    async (method) => {
      const { resolver, install } = setup();

      await expect(
        resolver[method](
          CUSTOM_UNIVERSAL_IDENTIFIER,
          undefined,
          OTHER_WORKSPACE,
        ),
      ).rejects.toThrow('No application registration found');
      expect(install).not.toHaveBeenCalled();

      await resolver[method](CUSTOM_UNIVERSAL_IDENTIFIER, undefined, WORKSPACE);

      expect(install).toHaveBeenCalledWith(
        expect.objectContaining({
          appRegistrationId: 'custom-registration-id',
          workspaceId: 'workspace-id',
        }),
      );
    },
  );
});
