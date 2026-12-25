import { AddViewContractFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-instance-command-fast-1795400000000-add-view-contract';
import { BackfillApplicationRegistrationAvailabilityCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795300000001-backfill-application-registration-availability.command';
import { AddViewContractTableCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795400000001-add-view-contract-table.command';
import { BackfillViewContractsCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795400000002-backfill-view-contracts.command';
import { AskForViewContractInSkillsCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1798164714000-ask-for-view-contract-in-skills.command';
import { AddViewContractTaskFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-instance-command-fast-1795600000000-add-view-contract-task';
import { AdoptViewContractTasksCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795600000001-adopt-view-contract-tasks.command';
import { ADD_VIEW_CONTRACT_TASK_UPGRADE_COMMAND_NAME } from 'src/database/commands/upgrade-version-command/2-51/add-view-contract-task-upgrade-command-name.constant';
import { ADD_VIEW_CONTRACT_UPGRADE_COMMAND_NAME } from 'src/database/commands/upgrade-version-command/2-51/add-view-contract-upgrade-command-name.constant';
import { UpgradeCommandRegistryService } from 'src/engine/core-modules/upgrade/services/upgrade-command-registry.service';
import {
  UpgradeSequenceReaderService,
  type WorkspaceUpgradeStep,
} from 'src/engine/core-modules/upgrade/services/upgrade-sequence-reader.service';

const buildReader = () => {
  const providers = [
    new AddViewContractFastInstanceCommand(),
    new AddViewContractTaskFastInstanceCommand(),
    new BackfillApplicationRegistrationAvailabilityCommand(
      {} as never,
      {} as never,
    ),
    new AddViewContractTableCommand({} as never, {} as never),
    new BackfillViewContractsCommand(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    ),
    new AskForViewContractInSkillsCommand(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    ),
    new AdoptViewContractTasksCommand(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    ),
  ].map((instance) => ({ instance, metatype: instance.constructor }));

  const registry = new UpgradeCommandRegistryService({
    getProviders: () => providers,
  } as never);

  registry.onModuleInit();

  return new UpgradeSequenceReaderService(registry);
};

describe('view contract in the upgrade sequence', () => {
  const reader = buildReader();
  const sequence = reader.getUpgradeSequence();
  const findStep = (timestamp: number) =>
    sequence.find((step) =>
      step.name.endsWith(`_${timestamp}`),
    ) as WorkspaceUpgradeStep;
  const lastReleasedStep = findStep(1795300000001);
  const tableStep = findStep(1795400000001);
  const backfillStep = findStep(1795400000002);
  const adoptStep = findStep(1795600000001);
  const skillsStep = findStep(1798164714000);

  const getPendingNames = (cursor: WorkspaceUpgradeStep) =>
    reader
      .getPendingWorkspaceCommands({
        workspaceCommands: reader.collectWorkspaceCommandsStartingFrom({
          sequence,
          fromWorkspaceCommand: lastReleasedStep,
        }),
        workspaceCursor: { name: cursor.name, status: 'completed' },
      })
      .map(({ name }) => name);

  it('names the instance commands the entity and its task columns are introduced by', () => {
    expect(sequence.map(({ name }) => name)).toEqual(
      expect.arrayContaining([
        ADD_VIEW_CONTRACT_UPGRADE_COMMAND_NAME,
        ADD_VIEW_CONTRACT_TASK_UPGRADE_COMMAND_NAME,
      ]),
    );
  });

  it('is pending, table first, on an instance past the 2.51 instance commands', () => {
    expect(getPendingNames(lastReleasedStep)).toEqual([
      tableStep.name,
      backfillStep.name,
      adoptStep.name,
      skillsStep.name,
    ]);
  });

  it('still runs the skills step on a workspace that already adopted the tasks', () => {
    expect(getPendingNames(adoptStep)).toEqual([skillsStep.name]);
  });

  it('is not pending again once completed', () => {
    expect(getPendingNames(skillsStep)).toEqual([]);
  });
});
