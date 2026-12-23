import { AddApplicationRegistrationAvailabilityFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-instance-command-fast-1795300000000-add-application-registration-availability';
import { UnlistRegistrySyncedRegistrationsCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795200000000-unlist-registry-synced-registrations.command';
import { BackfillApplicationRegistrationAvailabilityCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795300000001-backfill-application-registration-availability.command';
import { ADD_APPLICATION_REGISTRATION_AVAILABILITY_UPGRADE_COMMAND_NAME } from 'src/database/commands/upgrade-version-command/2-51/add-application-registration-availability-upgrade-command-name.constant';
import { UpgradeCommandRegistryService } from 'src/engine/core-modules/upgrade/services/upgrade-command-registry.service';
import {
  UpgradeSequenceReaderService,
  type WorkspaceUpgradeStep,
} from 'src/engine/core-modules/upgrade/services/upgrade-sequence-reader.service';

const buildReader = () => {
  const providers = [
    new AddApplicationRegistrationAvailabilityFastInstanceCommand(),
    new UnlistRegistrySyncedRegistrationsCommand({} as never, {} as never),
    new BackfillApplicationRegistrationAvailabilityCommand(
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

describe('application registration availability in the upgrade sequence', () => {
  const reader = buildReader();
  const sequence = reader.getUpgradeSequence();
  const lastReleasedWorkspaceStep = sequence.find((step) =>
    step.name.endsWith('_1795200000000'),
  ) as WorkspaceUpgradeStep;
  const backfill = sequence.find((step) =>
    step.name.endsWith('_1795300000001'),
  ) as WorkspaceUpgradeStep;

  it('names the instance command the entities are introduced by', () => {
    expect(
      sequence.map((step) => step.name),
    ).toContain(ADD_APPLICATION_REGISTRATION_AVAILABILITY_UPGRADE_COMMAND_NAME);
  });

  it('adds a workspace step right after the previous last 2.51 workspace command', () => {
    expect(backfill.kind).toBe('workspace');
    expect(sequence.indexOf(backfill)).toBe(
      sequence.indexOf(lastReleasedWorkspaceStep) + 1,
    );
  });

  it('is pending on an instance whose cursor is already past the 2.51 workspace block', () => {
    const segment = reader.collectWorkspaceCommandsStartingFrom({
      sequence,
      fromWorkspaceCommand: lastReleasedWorkspaceStep,
    });

    expect(
      reader
        .getPendingWorkspaceCommands({
          workspaceCommands: segment,
          workspaceCursor: {
            name: lastReleasedWorkspaceStep.name,
            status: 'completed',
          },
        })
        .map((step) => step.name),
    ).toEqual([backfill.name]);
  });

  it('is not pending again once completed', () => {
    expect(
      reader.getPendingWorkspaceCommands({
        workspaceCommands: [lastReleasedWorkspaceStep, backfill],
        workspaceCursor: { name: backfill.name, status: 'completed' },
      }),
    ).toEqual([]);
  });
});
