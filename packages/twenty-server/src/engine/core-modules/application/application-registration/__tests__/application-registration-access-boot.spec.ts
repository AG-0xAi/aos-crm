import { ApplicationRegistrationGrantService } from 'src/engine/core-modules/application/application-registration/application-registration-grant.service';
import { ApplicationRegistrationLookupService } from 'src/engine/core-modules/application/application-registration/application-registration-lookup/application-registration-lookup.service';
import { MarketplaceQueryService } from 'src/engine/core-modules/application/application-marketplace/marketplace-query.service';

const LIFECYCLE_HOOKS = [
  'onModuleInit',
  'onApplicationBootstrap',
  'onModuleDestroy',
  'beforeApplicationShutdown',
  'onApplicationShutdown',
] as const;

// A repository that records any call or property read made through it.
const buildSpyRepository = (touched: string[]) =>
  new Proxy(
    {},
    {
      get: (_target, property) => {
        touched.push(String(property));

        return () => {
          throw new Error(`repository.${String(property)} used at boot`);
        };
      },
    },
  );

describe('access tables are read only by the access rule and the admin operations', () => {
  it('never touches the access or grant repositories while the providers are built and their lifecycle hooks run', async () => {
    const accessTouched: string[] = [];
    const grantTouched: string[] = [];
    const registrationRepository = {};
    const access = buildSpyRepository(accessTouched) as never;
    const grant = buildSpyRepository(grantTouched) as never;

    const lookup = new ApplicationRegistrationLookupService(
      registrationRepository as never,
      access,
      grant,
    );
    const grantService = new ApplicationRegistrationGrantService(
      registrationRepository as never,
      grant,
      access,
      {} as never,
    );
    const marketplaceQuery = new MarketplaceQueryService(
      lookup,
      {} as never,
      {} as never,
      {} as never,
    );

    for (const provider of [lookup, grantService, marketplaceQuery]) {
      for (const hook of LIFECYCLE_HOOKS) {
        const candidate = (provider as unknown as Record<string, unknown>)[
          hook
        ];

        if (typeof candidate === 'function') {
          await candidate.call(provider);
        }
      }
    }

    expect(accessTouched).toEqual([]);
    expect(grantTouched).toEqual([]);
  });
});
