import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { WorkspaceActivationStatus } from 'twenty-shared/workspace';
import { Repository } from 'typeorm';

import { SentryCronMonitor } from 'src/engine/core-modules/cron/sentry-cron-monitor.decorator';
import { Process } from 'src/engine/core-modules/message-queue/decorators/process.decorator';
import { Processor } from 'src/engine/core-modules/message-queue/decorators/processor.decorator';
import { MessageQueue } from 'src/engine/core-modules/message-queue/message-queue.constants';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { VIEW_CONTRACT_FRESHNESS_CRON_PATTERN } from 'src/engine/metadata-modules/view/constants/view-contract-freshness-cron-pattern.constant';
import { ViewContractFreshnessService } from 'src/engine/metadata-modules/view/services/view-contract-freshness.service';

export type ViewContractFreshnessCronJobData = { now?: string | Date };

@Processor(MessageQueue.cronQueue)
export class ViewContractFreshnessCronJob {
  private readonly logger = new Logger(ViewContractFreshnessCronJob.name);

  constructor(
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
    private readonly viewContractFreshnessService: ViewContractFreshnessService,
  ) {}

  @Process(ViewContractFreshnessCronJob.name)
  @SentryCronMonitor(
    ViewContractFreshnessCronJob.name,
    VIEW_CONTRACT_FRESHNESS_CRON_PATTERN,
  )
  async handle(data?: ViewContractFreshnessCronJobData): Promise<void> {
    const now = new Date(data?.now ?? Date.now());
    const workspaces = await this.workspaceRepository.find({
      where: { activationStatus: WorkspaceActivationStatus.ACTIVE },
      select: ['id'],
      order: { id: 'ASC' },
    });

    for (const { id: workspaceId } of workspaces) {
      try {
        await this.viewContractFreshnessService.checkWorkspace({
          workspaceId,
          now,
        });
      } catch (error) {
        // The message can quote view names or records, so it stays out
        this.logger.error(
          `View contract check failed in workspace ${workspaceId} (${error instanceof Error ? error.name : 'unknown error'})`,
        );
      }
    }
  }
}
