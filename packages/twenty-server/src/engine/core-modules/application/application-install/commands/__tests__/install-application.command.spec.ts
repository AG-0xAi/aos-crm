import { InstallApplicationCommand } from 'src/engine/core-modules/application/application-install/commands/install-application.command';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';

describe('InstallApplicationCommand access check', () => {
  it('installs with bypassAccessCheck', async () => {
    const installApplication = jest.fn().mockResolvedValue(true);

    const command = new InstallApplicationCommand(
      {
        findOne: jest.fn().mockResolvedValue({
          id: 'registration-id',
          universalIdentifier: 'app-uid',
          name: 'App',
          sourceType: ApplicationRegistrationSourceType.TARBALL,
          latestAvailableVersion: '1.0.0',
        }),
      } as never,
      { exists: jest.fn().mockResolvedValue(false) } as never,
      { find: jest.fn().mockResolvedValue([]) } as never,
      { installApplication } as never,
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
    );

    await command.run([], {
      applicationRegistrationUniversalIdentifier: 'app-uid',
      workspaceId: new Set(['workspace-id']),
      yes: true,
    });

    expect(installApplication).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'workspace-id',
        bypassAccessCheck: true,
      }),
    );
  });
});
