import { ApplicationInstallResolver } from 'src/engine/core-modules/application/application-install/application-install.resolver';
import { MarketplaceQueryService } from 'src/engine/core-modules/application/application-marketplace/marketplace-query.service';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';

const NPM_UNIVERSAL_IDENTIFIER = '66a504cc-0a75-410e-a43f-cdeae1db1522';
const FINANZAS_UNIVERSAL_IDENTIFIER = 'e591c455-b58d-471b-9b56-99d444b33c0c';
const WORKSPACE = { id: 'workspace-id' } as never;

const registrations: Record<string, Record<string, unknown>> = {
  [NPM_UNIVERSAL_IDENTIFIER]: {
    id: 'npm-registration-id',
    universalIdentifier: NPM_UNIVERSAL_IDENTIFIER,
    sourceType: ApplicationRegistrationSourceType.NPM,
    isListed: false,
  },
  [FINANZAS_UNIVERSAL_IDENTIFIER]: {
    id: 'finanzas-registration-id',
    universalIdentifier: FINANZAS_UNIVERSAL_IDENTIFIER,
    sourceType: ApplicationRegistrationSourceType.TARBALL,
    isListed: false,
  },
};

const setup = () => {
  const install = jest.fn().mockResolvedValue(undefined);
  const marketplaceQueryService = new MarketplaceQueryService(
    {
      findOneByUniversalIdentifierGlobal: jest.fn(
        async (universalIdentifier: string) =>
          registrations[universalIdentifier] ?? null,
      ),
    } as never,
    {} as never,
    {} as never,
    {} as never,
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
});
