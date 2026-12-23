import { PreInstalledAppsService } from 'src/engine/core-modules/application/pre-installed-apps/pre-installed-apps.service';

const registration = { id: 'registration-id', name: 'Pre-installed app' };

const buildService = () => {
  const installApplication = jest.fn().mockResolvedValue(true);

  const service = new PreInstalledAppsService(
    { installApplication } as never,
    {
      find: jest.fn().mockResolvedValue([registration]),
      findOne: jest.fn().mockResolvedValue(registration),
    } as never,
    {
      iterate: jest.fn(
        async ({
          callback,
        }: {
          callback: (args: { workspaceId: string }) => Promise<void>;
        }) => {
          await callback({ workspaceId: 'workspace-id' });

          return { success: ['workspace-id'], fail: [] };
        },
      ),
    } as never,
    {} as never,
  );

  return { service, installApplication };
};

describe('PreInstalledAppsService access check', () => {
  it.each([
    [
      'installOnWorkspace',
      (service: PreInstalledAppsService) =>
        service.installOnWorkspace('workspace-id'),
    ],
    [
      'backfillApplicationOnAllWorkspaces',
      (service: PreInstalledAppsService) =>
        service.backfillApplicationOnAllWorkspaces(registration.id),
    ],
  ])('%s installs with bypassAccessCheck', async (_name, run) => {
    const { service, installApplication } = buildService();

    await run(service);

    expect(installApplication).toHaveBeenCalledTimes(1);
    expect(installApplication).toHaveBeenCalledWith({
      appRegistrationId: registration.id,
      workspaceId: 'workspace-id',
      bypassAccessCheck: true,
    });
  });
});
