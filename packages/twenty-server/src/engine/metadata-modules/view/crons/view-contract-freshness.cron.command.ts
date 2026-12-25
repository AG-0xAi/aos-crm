import { Command, CommandRunner } from 'nest-commander';

import { InjectMessageQueue } from 'src/engine/core-modules/message-queue/decorators/message-queue.decorator';
import { MessageQueue } from 'src/engine/core-modules/message-queue/message-queue.constants';
import { MessageQueueService } from 'src/engine/core-modules/message-queue/services/message-queue.service';
import { VIEW_CONTRACT_FRESHNESS_CRON_PATTERN } from 'src/engine/metadata-modules/view/constants/view-contract-freshness-cron-pattern.constant';
import { ViewContractFreshnessCronJob } from 'src/engine/metadata-modules/view/crons/view-contract-freshness.cron.job';

@Command({
  name: 'cron:view-contract-freshness',
  description:
    'Starts a cron job to check the view contracts of every workspace once a day',
})
export class ViewContractFreshnessCronCommand extends CommandRunner {
  constructor(
    @InjectMessageQueue(MessageQueue.cronQueue)
    private readonly messageQueueService: MessageQueueService,
  ) {
    super();
  }

  async run(): Promise<void> {
    await this.messageQueueService.addCron<undefined>({
      jobName: ViewContractFreshnessCronJob.name,
      data: undefined,
      options: {
        repeat: {
          pattern: VIEW_CONTRACT_FRESHNESS_CRON_PATTERN,
        },
      },
    });
  }
}
