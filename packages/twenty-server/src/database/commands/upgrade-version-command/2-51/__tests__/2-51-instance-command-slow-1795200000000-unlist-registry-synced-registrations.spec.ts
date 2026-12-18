import { UnlistRegistrySyncedRegistrationsSlowInstanceCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-instance-command-slow-1795200000000-unlist-registry-synced-registrations';

describe('UnlistRegistrySyncedRegistrationsSlowInstanceCommand', () => {
  it('only unlists listed NPM registrations and can run twice', async () => {
    const query = jest.fn().mockResolvedValue(undefined);
    const command = new UnlistRegistrySyncedRegistrationsSlowInstanceCommand();

    await command.runDataMigration({ query } as never);
    await command.runDataMigration({ query } as never);

    expect(query).toHaveBeenCalledTimes(2);
    const sql = query.mock.calls[0][0] as string;

    expect(sql).toContain(`SET "isListed" = false`);
    expect(sql).toContain(`"sourceType" = 'npm'`);
    expect(sql).toContain(`"isListed" = true`);
    expect(sql).not.toMatch(/tarball/i);
    expect(query.mock.calls[1][0]).toBe(sql);
  });
});
