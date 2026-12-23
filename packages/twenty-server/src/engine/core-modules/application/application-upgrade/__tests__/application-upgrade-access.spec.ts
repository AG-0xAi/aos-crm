import { ApplicationInstallService } from 'src/engine/core-modules/application/application-install/application-install.service';
import { ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';
import { ApplicationUpgradeService } from 'src/engine/core-modules/application/application-upgrade/application-upgrade.service';
import { ApplicationExceptionCode } from 'src/engine/core-modules/application/application.exception';

const registration = {
  id: 'registration-id',
  universalIdentifier: 'app-uid',
  name: 'Tarball app',
  sourceType: ApplicationRegistrationSourceType.TARBALL,
  isListed: false,
};

const buildUpgrade = (installedVersion: string | null) => {
  const withLock = jest.fn().mockResolvedValue(true);
  const registrationRepository = {
    findOne: jest.fn().mockResolvedValue(registration),
    findOneOrFail: jest.fn().mockResolvedValue(registration),
  };

  const installService = new ApplicationInstallService(
    registrationRepository as never,
    {} as never,
    {
      findByUniversalIdentifier: jest
        .fn()
        .mockResolvedValue({ id: 'application-id', version: installedVersion }),
    } as never,
    {
      findGrantedRegistrationIds: jest.fn().mockResolvedValue(new Set()),
      findAvailabilityByRegistrationIds: jest
        .fn()
        .mockResolvedValue(
          new Map([
            [registration.id, ApplicationRegistrationAvailability.NONE],
          ]),
        ),
    } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { withLock } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );

  const upgradeService = new ApplicationUpgradeService(
    registrationRepository as never,
    {} as never,
    {} as never,
    installService,
    {} as never,
    {} as never,
    {} as never,
  );

  return {
    withLock,
    upgrade: () =>
      upgradeService.upgradeApplication({
        appRegistrationId: registration.id,
        targetVersion: '2.0.0',
        workspaceId: 'workspace-id',
      }),
  };
};

describe('application upgrade and the install access rule', () => {
  it('upgrades an installed app of a NONE registration', async () => {
    const { upgrade, withLock } = buildUpgrade('1.0.0');

    await expect(upgrade()).resolves.toBe(true);
    expect(withLock).toHaveBeenCalledTimes(1);
  });

  it('refuses a row without a version, which does not count as installed', async () => {
    const { upgrade, withLock } = buildUpgrade(null);

    await expect(upgrade()).rejects.toMatchObject({
      code: ApplicationExceptionCode.FORBIDDEN,
    });
    expect(withLock).not.toHaveBeenCalled();
  });
});
