import { FieldActorSource } from 'twenty-shared/types';

import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';

export const createViewContractTask = async ({
  transactionScope,
  title,
  ownerWorkspaceMemberId,
  shouldSkipEventEmission = false,
}: {
  transactionScope: WorkspaceTransactionScope;
  title: string;
  ownerWorkspaceMemberId: string | null;
  shouldSkipEventEmission?: boolean;
}): Promise<void> => {
  const actor = {
    source: FieldActorSource.SYSTEM,
    name: 'System',
    workspaceMemberId: null,
    context: {},
  };

  await transactionScope
    .getRepository(
      'task',
      { shouldBypassPermissionChecks: true },
      { shouldSkipEventEmission },
    )
    .insert({
      title,
      status: 'TODO',
      assigneeId: ownerWorkspaceMemberId,
      createdBy: actor,
      updatedBy: actor,
    });
};
