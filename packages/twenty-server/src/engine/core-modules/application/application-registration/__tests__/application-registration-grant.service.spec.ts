import { ApplicationRegistrationGrantService } from 'src/engine/core-modules/application/application-registration/application-registration-grant.service';
import { ApplicationRegistrationExceptionCode } from 'src/engine/core-modules/application/application-registration/application-registration.exception';
import { ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';

const REGISTRATION_ID = 'registration-id';

const buildService = ({
  sourceType = ApplicationRegistrationSourceType.TARBALL,
  grants = [],
}: {
  sourceType?: ApplicationRegistrationSourceType;
  grants?: unknown[];
} = {}) => {
  const accessRepository = { upsert: jest.fn() };

  const service = new ApplicationRegistrationGrantService(
    {
      findOne: jest.fn().mockResolvedValue({ id: REGISTRATION_ID, sourceType }),
      existsBy: jest.fn().mockResolvedValue(true),
    } as never,
    { find: jest.fn().mockResolvedValue(grants) } as never,
    accessRepository as never,
    {} as never,
  );

  return { service, accessRepository };
};

describe('ApplicationRegistrationGrantService', () => {
  it('skips the grant of a deleted workspace and keeps the others', async () => {
    const { service } = buildService({
      grants: [
        { id: 'grant-deleted', workspaceId: 'deleted', workspace: null },
        {
          id: 'grant-live',
          workspaceId: 'live',
          workspace: { displayName: 'Live', subdomain: 'live' },
        },
      ],
    });

    const grants = await service.findGrants({
      applicationRegistrationId: REGISTRATION_ID,
    });

    expect(grants).toEqual([
      expect.objectContaining({ id: 'grant-live', workspaceName: 'Live' }),
    ]);
  });

  it.each([
    ApplicationRegistrationAvailability.NONE,
    ApplicationRegistrationAvailability.GRANTED,
  ])('rejects %s on an OAUTH_ONLY registration', async (availability) => {
    const { service, accessRepository } = buildService({
      sourceType: ApplicationRegistrationSourceType.OAUTH_ONLY,
    });

    await expect(
      service.setAvailability({
        applicationRegistrationId: REGISTRATION_ID,
        availability,
        updatedByUserId: null,
      }),
    ).rejects.toMatchObject({
      code: ApplicationRegistrationExceptionCode.INVALID_INPUT,
    });
    expect(accessRepository.upsert).not.toHaveBeenCalled();
  });

  it.each([
    [
      ApplicationRegistrationSourceType.OAUTH_ONLY,
      ApplicationRegistrationAvailability.ALL,
    ],
    [
      ApplicationRegistrationSourceType.TARBALL,
      ApplicationRegistrationAvailability.NONE,
    ],
  ])('accepts on %s the availability %s', async (sourceType, availability) => {
    const { service, accessRepository } = buildService({ sourceType });

    await service.setAvailability({
      applicationRegistrationId: REGISTRATION_ID,
      availability,
      updatedByUserId: null,
    });

    expect(accessRepository.upsert).toHaveBeenCalledTimes(1);
  });
});
