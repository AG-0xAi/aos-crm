import { MarketplaceCatalogSyncService } from 'src/engine/core-modules/application/application-marketplace/marketplace-catalog-sync.service';

describe('MarketplaceCatalogSyncService listing flag', () => {
  it.each([false, true])(
    'imports registry apps with isListed=%s when the sync switch is %s',
    async (syncEnabled) => {
      const upsertFromCatalog = jest.fn().mockResolvedValue(null);
      const service = new MarketplaceCatalogSyncService(
        { upsertFromCatalog } as never,
        {
          findOneByUniversalIdentifierGlobal: jest.fn().mockResolvedValue(null),
        } as never,
        {} as never,
        {} as never,
        {
          fetchAppsFromRegistry: jest
            .fn()
            .mockResolvedValue([
              { name: 'pkg', version: '1.0.0', description: '', author: 'x' },
            ]),
          fetchManifestFromRegistryCdn: jest.fn().mockResolvedValue({
            application: {
              universalIdentifier: '97141c95-2870-5662-8992-44fb6536be9a',
              displayName: 'Pkg',
            },
          }),
        } as never,
        {} as never,
        { get: jest.fn().mockReturnValue(syncEnabled) } as never,
      );

      await service.syncCatalog();

      expect(upsertFromCatalog).toHaveBeenCalledWith(
        expect.objectContaining({ isListed: syncEnabled }),
      );
    },
  );
});
