import { type Repository } from 'typeorm';

import { ApplicationInstallService } from 'src/engine/core-modules/application/application-install/application-install.service';
import { TriggerInstallApplicationJob } from 'src/engine/core-modules/application/application-install/jobs/trigger-install-application.job';
import { type ApplicationLookupService } from 'src/engine/core-modules/application/application-lookup/application-lookup.service';
import { type ApplicationRegistrationLookupService } from 'src/engine/core-modules/application/application-registration/application-registration-lookup/application-registration-lookup.service';
import { type ApplicationRegistrationEntity } from 'src/engine/core-modules/application/application-registration/application-registration.entity';
import { ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';
import { ApplicationExceptionCode } from 'src/engine/core-modules/application/application.exception';
import { type CacheLockService } from 'src/engine/core-modules/cache-lock/cache-lock.service';

const REGISTRATION_ID = 'registration-id';
const WORKSPACE_ID = 'workspace-b';

describe('TriggerInstallApplicationJob access re-check', () => {
  const withLock = jest.fn();
  const findGrantedRegistrationIds = jest.fn();
  const findAvailabilityByRegistrationIds = jest.fn();

  const installService = new ApplicationInstallService(
    {
      findOne: jest.fn().mockResolvedValue({
        id: REGISTRATION_ID,
        universalIdentifier: 'app-uid',
        sourceType: ApplicationRegistrationSourceType.TARBALL,
        isListed: false,
      }),
    } as unknown as Repository<ApplicationRegistrationEntity>,
    {} as never,
    {
      findByUniversalIdentifier: jest.fn().mockResolvedValue(null),
    } as unknown as ApplicationLookupService,
    {
      findGrantedRegistrationIds,
      findAvailabilityByRegistrationIds,
    } as unknown as ApplicationRegistrationLookupService,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { withLock } as unknown as CacheLockService,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );

  const job = new TriggerInstallApplicationJob(installService);
  const context = { jobId: 'job-id', updateProgress: jest.fn() };
  const data = {
    applicationRegistrationId: REGISTRATION_ID,
    workspaceId: WORKSPACE_ID,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    withLock.mockResolvedValue(true);
    findAvailabilityByRegistrationIds.mockResolvedValue(
      new Map([[REGISTRATION_ID, ApplicationRegistrationAvailability.GRANTED]]),
    );
  });

  it('stops the install when the grant was revoked after enqueue', async () => {
    findGrantedRegistrationIds.mockResolvedValue(new Set());

    await expect(job.handle(data, context)).rejects.toMatchObject({
      code: ApplicationExceptionCode.FORBIDDEN,
    });
    expect(withLock).not.toHaveBeenCalled();
  });

  it('installs when the grant still holds', async () => {
    findGrantedRegistrationIds.mockResolvedValue(new Set([REGISTRATION_ID]));

    await job.handle(data, context);

    expect(withLock).toHaveBeenCalledTimes(1);
  });
});
