import { Logger } from '@nestjs/common';

import { ViewContractFreshnessCronJob } from 'src/engine/metadata-modules/view/crons/view-contract-freshness.cron.job';

describe('ViewContractFreshnessCronJob', () => {
  const now = new Date('2026-12-24T04:00:00.000Z');

  it('checks the other workspaces when one fails, and logs only its id', async () => {
    const logError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const checkWorkspace = jest
      .fn()
      .mockRejectedValueOnce(new Error('view «Secret deals» is broken'))
      .mockResolvedValue(undefined);
    const job = new ViewContractFreshnessCronJob(
      {
        find: jest.fn().mockResolvedValue([{ id: 'first' }, { id: 'second' }]),
      } as never,
      { checkWorkspace } as never,
    );

    // The queue serialises dates
    await job.handle({ now: now.toISOString() });

    expect(checkWorkspace.mock.calls).toEqual([
      [{ workspaceId: 'first', now }],
      [{ workspaceId: 'second', now }],
    ]);
    expect(logError.mock.calls).toEqual([
      ['View contract check failed in workspace first (Error)'],
    ]);
  });
});
