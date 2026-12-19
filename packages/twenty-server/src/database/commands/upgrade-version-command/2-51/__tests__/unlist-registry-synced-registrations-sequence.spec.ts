import { UnlistRegistrySyncedRegistrationsCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795200000000-unlist-registry-synced-registrations.command';
import { AddExplorePointerToBettyGuiaSkillCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795100000001-add-explore-pointer-to-betty-guia-skill.command';
import { UpgradeCommandRegistryService } from 'src/engine/core-modules/upgrade/services/upgrade-command-registry.service';
import {
  UpgradeSequenceReaderService,
  type WorkspaceUpgradeStep,
} from 'src/engine/core-modules/upgrade/services/upgrade-sequence-reader.service';

const buildReader = () => {
  const providers = [
    new AddExplorePointerToBettyGuiaSkillCommand(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    ),
    new UnlistRegistrySyncedRegistrationsCommand({} as never, {} as never),
  ].map((instance) => ({ instance, metatype: instance.constructor }));

  const registry = new UpgradeCommandRegistryService({
    getProviders: () => providers,
  } as never);

  registry.onModuleInit();

  return new UpgradeSequenceReaderService(registry);
};

describe('unlist of registry-synced registrations in the upgrade sequence', () => {
  const reader = buildReader();
  const sequence = reader.getUpgradeSequence();
  const lastBefore = sequence.find((step) =>
    step.name.endsWith('_1795100000001'),
  ) as WorkspaceUpgradeStep;
  const unlist = sequence.find((step) =>
    step.name.endsWith('_1795200000000'),
  ) as WorkspaceUpgradeStep;

  it('is a workspace step placed after the previous last 2.51 command', () => {
    expect(unlist.kind).toBe('workspace');
    expect(sequence.indexOf(unlist)).toBe(sequence.indexOf(lastBefore) + 1);
  });

  it('is pending for a workspace whose cursor is at 1795100000001', () => {
    const segment = reader.collectWorkspaceCommandsStartingFrom({
      sequence,
      fromWorkspaceCommand: lastBefore,
    });

    expect(
      reader
        .getPendingWorkspaceCommands({
          workspaceCommands: segment,
          workspaceCursor: { name: lastBefore.name, status: 'completed' },
        })
        .map((step) => step.name),
    ).toEqual([unlist.name]);
  });

  it('is not pending again once completed', () => {
    expect(
      reader.getPendingWorkspaceCommands({
        workspaceCommands: [lastBefore, unlist],
        workspaceCursor: { name: unlist.name, status: 'completed' },
      }),
    ).toEqual([]);
  });
});
