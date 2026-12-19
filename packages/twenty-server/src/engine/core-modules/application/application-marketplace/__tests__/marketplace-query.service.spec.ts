import { MarketplaceQueryService } from 'src/engine/core-modules/application/application-marketplace/marketplace-query.service';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';

const FINANZAS_UNIVERSAL_IDENTIFIER = 'e591c455-b58d-471b-9b56-99d444b33c0c';
const NPM_UNIVERSAL_IDENTIFIER = '66a504cc-0a75-410e-a43f-cdeae1db1522';

describe('MarketplaceQueryService.findMarketplaceAppDetail', () => {
  const buildService = (
    registration: Record<string, unknown>,
    installedApplication: unknown = null,
    findOneApplication = jest.fn().mockResolvedValue(installedApplication),
  ) =>
    new MarketplaceQueryService(
      {
        findOneByUniversalIdentifierGlobal: jest
          .fn()
          .mockResolvedValue(registration),
      } as never,
      {
        buildGalleryImageUrls: jest.fn().mockReturnValue([]),
        buildLogoUrl: jest.fn().mockReturnValue(null),
      } as never,
      {} as never,
      {
        countInstalledWorkspacesForApplication: jest.fn().mockResolvedValue(0),
        findOneApplication,
      } as never,
    );

  const registration = (overrides: Record<string, unknown>) => ({
    id: 'registration-id',
    name: 'App',
    manifest: null,
    ...overrides,
  });

  it('answers not found for an NPM registration nobody listed', async () => {
    const service = buildService(
      registration({
        universalIdentifier: NPM_UNIVERSAL_IDENTIFIER,
        sourceType: ApplicationRegistrationSourceType.NPM,
        isListed: false,
      }),
    );

    await expect(
      service.findMarketplaceAppDetail(NPM_UNIVERSAL_IDENTIFIER),
    ).rejects.toThrow('No application registration found');
  });

  it('hides an unlisted NPM registration even with a logo, vetted and an owner', async () => {
    const service = buildService(
      registration({
        universalIdentifier: NPM_UNIVERSAL_IDENTIFIER,
        sourceType: ApplicationRegistrationSourceType.NPM,
        isListed: false,
        logoFileId: 'logo-file-id',
        isVetted: true,
        ownerWorkspaceId: 'owner-workspace-id',
      }),
    );

    await expect(
      service.findMarketplaceAppDetail(NPM_UNIVERSAL_IDENTIFIER),
    ).rejects.toThrow('No application registration found');
  });

  it('still serves an unlisted NPM registration installed in the caller workspace', async () => {
    const findOneApplication = jest
      .fn()
      .mockResolvedValue({ id: 'application-id' });
    const service = buildService(
      registration({
        universalIdentifier: NPM_UNIVERSAL_IDENTIFIER,
        sourceType: ApplicationRegistrationSourceType.NPM,
        isListed: false,
      }),
      { id: 'application-id' },
      findOneApplication,
    );

    await expect(
      service.findMarketplaceAppDetail(
        NPM_UNIVERSAL_IDENTIFIER,
        'workspace-id',
      ),
    ).resolves.toMatchObject({ universalIdentifier: NPM_UNIVERSAL_IDENTIFIER });
    expect(findOneApplication).toHaveBeenCalledWith({
      universalIdentifier: NPM_UNIVERSAL_IDENTIFIER,
      workspaceId: 'workspace-id',
    });
  });

  it('hides an unlisted NPM registration when the caller workspace has not installed it', async () => {
    const service = buildService(
      registration({
        universalIdentifier: NPM_UNIVERSAL_IDENTIFIER,
        sourceType: ApplicationRegistrationSourceType.NPM,
        isListed: false,
      }),
      null,
    );

    await expect(
      service.findMarketplaceAppDetail(
        NPM_UNIVERSAL_IDENTIFIER,
        'workspace-id',
      ),
    ).rejects.toThrow('No application registration found');
  });

  it('still serves the unlisted TARBALL detail for share links', async () => {
    const service = buildService(
      registration({
        universalIdentifier: FINANZAS_UNIVERSAL_IDENTIFIER,
        sourceType: ApplicationRegistrationSourceType.TARBALL,
        isListed: false,
      }),
    );

    await expect(
      service.findMarketplaceAppDetail(FINANZAS_UNIVERSAL_IDENTIFIER),
    ).resolves.toMatchObject({
      universalIdentifier: FINANZAS_UNIVERSAL_IDENTIFIER,
    });
  });

  it('shows an NPM registration the operator listed', async () => {
    const service = buildService(
      registration({
        universalIdentifier: NPM_UNIVERSAL_IDENTIFIER,
        sourceType: ApplicationRegistrationSourceType.NPM,
        isListed: true,
      }),
    );

    await expect(
      service.findMarketplaceAppDetail(NPM_UNIVERSAL_IDENTIFIER),
    ).resolves.toMatchObject({ universalIdentifier: NPM_UNIVERSAL_IDENTIFIER });
  });

  it('shows the listed TARBALL registration', async () => {
    const service = buildService(
      registration({
        universalIdentifier: FINANZAS_UNIVERSAL_IDENTIFIER,
        sourceType: ApplicationRegistrationSourceType.TARBALL,
        isListed: true,
      }),
    );

    await expect(
      service.findMarketplaceAppDetail(FINANZAS_UNIVERSAL_IDENTIFIER),
    ).resolves.toMatchObject({
      universalIdentifier: FINANZAS_UNIVERSAL_IDENTIFIER,
    });
  });

  it('keeps install lookups independent from the user catalog filter', async () => {
    const service = buildService(
      registration({
        universalIdentifier: NPM_UNIVERSAL_IDENTIFIER,
        sourceType: ApplicationRegistrationSourceType.NPM,
        isListed: false,
      }),
    );

    await expect(
      service.findRegistrationByUniversalIdentifier(NPM_UNIVERSAL_IDENTIFIER),
    ).resolves.toMatchObject({ universalIdentifier: NPM_UNIVERSAL_IDENTIFIER });
  });

  it('refuses an install lookup of a hidden NPM registration', async () => {
    const service = buildService(
      registration({
        universalIdentifier: NPM_UNIVERSAL_IDENTIFIER,
        sourceType: ApplicationRegistrationSourceType.NPM,
        isListed: false,
      }),
    );

    await expect(
      service.findInstallableRegistrationByUniversalIdentifier(
        NPM_UNIVERSAL_IDENTIFIER,
      ),
    ).rejects.toThrow('No application registration found');
  });

  it('allows an install lookup of an unlisted TARBALL registration', async () => {
    const service = buildService(
      registration({
        universalIdentifier: FINANZAS_UNIVERSAL_IDENTIFIER,
        sourceType: ApplicationRegistrationSourceType.TARBALL,
        isListed: false,
      }),
    );

    await expect(
      service.findInstallableRegistrationByUniversalIdentifier(
        FINANZAS_UNIVERSAL_IDENTIFIER,
      ),
    ).resolves.toMatchObject({
      universalIdentifier: FINANZAS_UNIVERSAL_IDENTIFIER,
    });
  });
});
